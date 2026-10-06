// Every model call in MarshalDesk goes through here. A model setting picks its provider
// (see ai/providers.ts): an OpenAI-compatible gateway (LiteLLM, vLLM, Ollama, LM Studio),
// OpenAI, Google Gemini, or Anthropic. Callers never see the difference.
import { anthropicJson, anthropicModels, anthropicStream, anthropicText } from "./ai/anthropic"
import {
  openAiCompatibleEndpoint,
  providerLabel,
  resolveModel,
  type ProviderId,
} from "./ai/providers"
import { AIError, type ChatMessage, type StreamEvent, type ToolDef } from "./ai/types"
import { aiConfig, type Effort } from "./config"

export { AIError, type ChatMessage, type StreamEvent, type ToolDef }
export { resolveModel, providerLabel, type ProviderId }

// ---------- OpenAI-compatible transport ----------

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

/**
 * Request fields that differ between OpenAI-compatible providers.
 * OpenAI's current models take max_completion_tokens, reject custom temperature on
 * reasoning models, and accept reasoning_effort.
 */
function tuning(
  provider: Exclude<ProviderId, "anthropic">,
  model: string,
  opts: { maxTokens: number; temperature: number; effort?: Effort },
) {
  if (provider === "openai") {
    const reasoning = /^(gpt-5|o\d)/.test(model)
    return {
      max_completion_tokens: opts.maxTokens * (reasoning ? 4 : 1),
      ...(reasoning
        ? { reasoning_effort: opts.effort ?? "low" }
        : { temperature: opts.temperature }),
    }
  }
  return { max_tokens: opts.maxTokens, temperature: opts.temperature }
}

function endpointFor(provider: Exclude<ProviderId, "anthropic">) {
  const ep = openAiCompatibleEndpoint(provider)
  if (provider !== "openai-compatible" && !ep.apiKey) {
    throw new AIError(`${providerLabel(provider)} is selected but ${ep.keyName} is not set`)
  }
  return ep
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

// ---------- Public operations ----------

export async function chatJson<T>(args: {
  model: string
  messages: ChatMessage[]
  schemaName: string
  schema: Record<string, unknown>
  temperature?: number
  maxTokens?: number
  effort?: Effort
  signal?: AbortSignal
}): Promise<T> {
  const { provider, model } = resolveModel(args.model)
  if (provider === "anthropic") {
    return (await anthropicJson({ ...args, model })) as T
  }
  const ep = endpointFor(provider)
  const res = await post(
    `${ep.baseUrl}/chat/completions`,
    ep.apiKey,
    {
      model,
      messages: args.messages,
      ...tuning(provider, model, {
        maxTokens: args.maxTokens ?? 400,
        temperature: args.temperature ?? 0,
        effort: args.effort,
      }),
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
  effort?: Effort
  signal?: AbortSignal
}): Promise<string> {
  const { provider, model } = resolveModel(args.model)
  if (provider === "anthropic") return anthropicText({ ...args, model })
  const ep = endpointFor(provider)
  const res = await post(
    `${ep.baseUrl}/chat/completions`,
    ep.apiKey,
    {
      model,
      messages: args.messages,
      ...tuning(provider, model, {
        maxTokens: args.maxTokens ?? 800,
        temperature: args.temperature ?? 0.3,
        effort: args.effort,
      }),
    },
    args.signal,
  )
  const data = (await res.json()) as { choices?: { message?: { content?: string | null } }[] }
  return data.choices?.[0]?.message?.content ?? ""
}

/** Streams text deltas, and reports tool calls once their arguments are complete. */
export async function* streamChat(args: {
  model: string
  messages: ChatMessage[]
  tools?: ToolDef[]
  temperature?: number
  maxTokens?: number
  effort?: Effort
  signal?: AbortSignal
}): AsyncGenerator<StreamEvent> {
  const { provider, model } = resolveModel(args.model)
  if (provider === "anthropic") {
    yield* anthropicStream({ ...args, model })
    return
  }
  const cfg = aiConfig()
  const ep = endpointFor(provider)
  const res = await post(
    `${ep.baseUrl}/chat/completions`,
    ep.apiKey,
    {
      model,
      messages: args.messages,
      stream: true,
      ...tuning(provider, model, {
        maxTokens: args.maxTokens ?? 900,
        temperature: args.temperature ?? 0.2,
        effort: args.effort,
      }),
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
            refusal?: string | null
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
      if (delta?.refusal) finishReason = "refusal"
      if (choice.finish_reason) finishReason = choice.finish_reason
    }
  }
  if (finishReason === "refusal" || finishReason === "content_filter") {
    yield { type: "refusal" }
  }
  for (const call of toolCalls.values()) {
    if (call.name) yield { type: "tool_call", name: call.name, arguments: call.arguments }
  }
  yield { type: "done", finishReason }
}

// ---------- Embeddings ----------

function embeddingEndpoint() {
  const cfg = aiConfig().embedding
  const { provider, model } = resolveModel(cfg.model)
  if (provider === "anthropic") {
    throw new AIError(
      "Anthropic has no embeddings API. Set EMBEDDING_MODEL to an Ollama, OpenAI or Gemini model.",
    )
  }
  // A bare model name always uses EMBEDDING_BASE_URL (the bundled Ollama by default),
  // even when AI_PROVIDER points chat elsewhere.
  if (!cfg.model.startsWith(`${provider}:`)) {
    return {
      provider: "openai-compatible" as const,
      model,
      baseUrl: cfg.baseUrl,
      apiKey: cfg.apiKey,
    }
  }
  const ep = endpointFor(provider)
  return { provider, model, baseUrl: ep.baseUrl, apiKey: ep.apiKey }
}

export async function embed(inputs: string[], signal?: AbortSignal): Promise<number[][]> {
  const cfg = aiConfig().embedding
  const ep = embeddingEndpoint()
  const out: number[][] = []
  const batchSize = 16
  for (let i = 0; i < inputs.length; i += batchSize) {
    const batch = inputs.slice(i, i + batchSize)
    const res = await post(
      `${ep.baseUrl}/embeddings`,
      ep.apiKey,
      {
        model: ep.model,
        input: batch,
        // Hosted models are larger by default; ask for the size the database stores.
        ...(ep.provider !== "openai-compatible" ? { dimensions: cfg.dimensions } : {}),
      },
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

/** Queries get the retrieval instruction that Qwen3 embedding models expect. Documents are embedded as-is. */
export async function embedQuery(text: string, signal?: AbortSignal): Promise<number[]> {
  const cfg = aiConfig().embedding
  const useInstruction = cfg.queryInstruction && /qwen/i.test(cfg.model)
  const input = useInstruction ? `Instruct: ${cfg.queryInstruction}\nQuery: ${text}` : text
  const [vector] = await embed([input], signal)
  if (!vector) throw new AIError("No embedding returned")
  return vector
}

// ---------- Discovery, for the dashboard's system status ----------

/** Model ids a provider offers. Throws if the provider cannot be reached. */
export async function listModels(provider: ProviderId, embeddings = false): Promise<string[]> {
  if (provider === "anthropic") return anthropicModels()
  const ep =
    embeddings && provider === "openai-compatible"
      ? { baseUrl: aiConfig().embedding.baseUrl, apiKey: aiConfig().embedding.apiKey }
      : endpointFor(provider)
  const res = await fetch(`${ep.baseUrl}/models`, {
    headers: ep.apiKey ? { authorization: `Bearer ${ep.apiKey}` } : {},
    signal: AbortSignal.timeout(5000),
  })
  if (!res.ok) throw new AIError(`HTTP ${res.status}`, res.status)
  const data = (await res.json()) as { data?: { id: string }[] }
  // Gemini returns ids like "models/gemini-2.5-flash".
  return (data.data ?? []).map((m) => m.id.replace(/^models\//, ""))
}
