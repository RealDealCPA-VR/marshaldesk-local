// A small client for OpenAI-compatible endpoints (LiteLLM, vLLM, Ollama, OpenAI).
// Every model call in MarshalDesk goes through here, so swapping a gateway is one env var.
import { aiConfig } from "./config"

export type ChatMessage =
  | { role: "system" | "user" | "assistant"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: unknown[] }

export type ToolDef = {
  type: "function"
  function: { name: string; description: string; parameters: Record<string, unknown> }
}

export class AIError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = "AIError"
  }
}

function headers(apiKey: string) {
  const h: Record<string, string> = { "content-type": "application/json" }
  if (apiKey) h.authorization = `Bearer ${apiKey}`
  return h
}

async function post(
  url: string,
  apiKey: string,
  body: unknown,
  signal?: AbortSignal,
  timeoutMs?: number,
) {
  const timeout = AbortSignal.timeout(timeoutMs ?? aiConfig().timeoutMs)
  const res = await fetch(url, {
    method: "POST",
    headers: headers(apiKey),
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  if (!res.ok) {
    const text = await res.text().catch(() => "")
    throw new AIError(`${url} -> ${res.status}: ${text.slice(0, 500)}`, res.status)
  }
  return res
}

/** Pull the first JSON object out of a model reply, tolerating code fences. */
export function extractJson(text: string): unknown {
  const trimmed = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```$/, "")
  try {
    return JSON.parse(trimmed)
  } catch {
    const start = trimmed.indexOf("{")
    const end = trimmed.lastIndexOf("}")
    if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1))
    throw new AIError(`Model did not return JSON: ${text.slice(0, 200)}`)
  }
}

export async function chatJson<T>(args: {
  model: string
  messages: ChatMessage[]
  schemaName: string
  schema: Record<string, unknown>
  temperature?: number
  maxTokens?: number
  signal?: AbortSignal
}): Promise<T> {
  const cfg = aiConfig()
  const res = await post(
    `${cfg.baseUrl}/chat/completions`,
    cfg.apiKey,
    {
      model: args.model,
      messages: args.messages,
      temperature: args.temperature ?? 0,
      max_tokens: args.maxTokens ?? 400,
      response_format: {
        type: "json_schema",
        json_schema: { name: args.schemaName, schema: args.schema, strict: true },
      },
    },
    args.signal,
  )
  const data = (await res.json()) as { choices?: { message?: { content?: string | null } }[] }
  const content = data.choices?.[0]?.message?.content ?? ""
  return extractJson(content) as T
}

export async function chatText(args: {
  model: string
  messages: ChatMessage[]
  temperature?: number
  maxTokens?: number
  signal?: AbortSignal
}): Promise<string> {
  const cfg = aiConfig()
  const res = await post(
    `${cfg.baseUrl}/chat/completions`,
    cfg.apiKey,
    {
      model: args.model,
      messages: args.messages,
      temperature: args.temperature ?? 0.3,
      max_tokens: args.maxTokens ?? 800,
    },
    args.signal,
  )
  const data = (await res.json()) as { choices?: { message?: { content?: string | null } }[] }
  return data.choices?.[0]?.message?.content ?? ""
}

export type StreamEvent =
  | { type: "text"; delta: string }
  | { type: "tool_call"; name: string; arguments: string }
  | { type: "done"; finishReason: string | null }

/** Streams text deltas, and reports tool calls once their arguments are complete. */
export async function* streamChat(args: {
  model: string
  messages: ChatMessage[]
  tools?: ToolDef[]
  temperature?: number
  maxTokens?: number
  signal?: AbortSignal
}): AsyncGenerator<StreamEvent> {
  const cfg = aiConfig()
  const res = await post(
    `${cfg.baseUrl}/chat/completions`,
    cfg.apiKey,
    {
      model: args.model,
      messages: args.messages,
      stream: true,
      temperature: args.temperature ?? 0.2,
      max_tokens: args.maxTokens ?? 900,
      ...(args.tools?.length ? { tools: args.tools, tool_choice: "auto" } : {}),
    },
    args.signal,
    cfg.timeoutMs * 2,
  )
  if (!res.body) throw new AIError("Empty stream body")

  const decoder = new TextDecoder()
  const reader = res.body.getReader()
  const toolCalls = new Map<number, { name: string; arguments: string }>()
  let buffer = ""
  let finishReason: string | null = null

  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let newline: number
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline).trim()
      buffer = buffer.slice(newline + 1)
      if (!line.startsWith("data:")) continue
      const payload = line.slice(5).trim()
      if (payload === "[DONE]") continue
      let chunk: {
        choices?: {
          delta?: {
            content?: string | null
            tool_calls?: { index?: number; function?: { name?: string; arguments?: string } }[]
          }
          finish_reason?: string | null
        }[]
      }
      try {
        chunk = JSON.parse(payload)
      } catch {
        continue
      }
      const choice = chunk.choices?.[0]
      if (!choice) continue
      const delta = choice.delta
      if (delta?.content) yield { type: "text", delta: delta.content }
      for (const tc of delta?.tool_calls ?? []) {
        const idx = tc.index ?? 0
        const entry = toolCalls.get(idx) ?? { name: "", arguments: "" }
        if (tc.function?.name) entry.name += tc.function.name
        if (tc.function?.arguments) entry.arguments += tc.function.arguments
        toolCalls.set(idx, entry)
      }
      if (choice.finish_reason) finishReason = choice.finish_reason
    }
  }
  for (const call of toolCalls.values()) {
    if (call.name) yield { type: "tool_call", name: call.name, arguments: call.arguments }
  }
  yield { type: "done", finishReason }
}

export async function embed(inputs: string[], signal?: AbortSignal): Promise<number[][]> {
  const cfg = aiConfig().embedding
  const out: number[][] = []
  const batchSize = 16
  for (let i = 0; i < inputs.length; i += batchSize) {
    const batch = inputs.slice(i, i + batchSize)
    const res = await post(
      `${cfg.baseUrl}/embeddings`,
      cfg.apiKey,
      { model: cfg.model, input: batch },
      signal,
      120_000,
    )
    const data = (await res.json()) as { data?: { index: number; embedding: number[] }[] }
    const rows = (data.data ?? []).sort((a, b) => a.index - b.index)
    if (rows.length !== batch.length)
      throw new AIError(`Expected ${batch.length} embeddings, got ${rows.length}`)
    for (const row of rows) {
      if (row.embedding.length !== cfg.dimensions) {
        throw new AIError(
          `Embedding has ${row.embedding.length} dimensions, expected ${cfg.dimensions}`,
        )
      }
      out.push(row.embedding)
    }
  }
  return out
}

/** Queries get the retrieval instruction. Documents are embedded as-is. */
export async function embedQuery(text: string, signal?: AbortSignal): Promise<number[]> {
  const cfg = aiConfig().embedding
  const input = cfg.queryInstruction ? `Instruct: ${cfg.queryInstruction}\nQuery: ${text}` : text
  const [vector] = await embed([input], signal)
  if (!vector) throw new AIError("No embedding returned")
  return vector
}
