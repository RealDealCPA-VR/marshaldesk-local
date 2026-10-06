// Anthropic (Claude) through the official SDK. Same three operations as the
// OpenAI-compatible client: JSON output, plain text, and a streamed answer with tools.
import Anthropic from "@anthropic-ai/sdk"
import type { Effort } from "../config"
import { aiConfig } from "../config"
import { AIError, type ChatMessage, type StreamEvent, type ToolDef } from "./types"

let client: Anthropic | undefined

function getClient() {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim()
  if (!apiKey) throw new AIError("Anthropic is selected but ANTHROPIC_API_KEY is not set")
  // Empty env values (as Docker Compose passes unset variables) mean "use the default".
  client ??= new Anthropic({
    apiKey,
    baseURL: process.env.ANTHROPIC_BASE_URL?.trim() || undefined,
    timeout: aiConfig().timeoutMs * 2,
    maxRetries: 2,
  })
  return client
}

/** Effort is accepted on Opus 4.5+, Sonnet 4.6+, Fable and Mythos; Haiku 4.5 and Sonnet 4.5 reject it. */
function supportsEffort(model: string) {
  return /claude-(opus-4-[5-9]|opus-5|sonnet-4-6|sonnet-5|fable|mythos)/.test(model)
}

/** Models where the server-side refusal fallback ("default" form) is available. */
function supportsDefaultFallback(model: string) {
  return /claude-(fable-5-1|opus-5-5|opus-5(?!-)|sonnet-5-5)/.test(model)
}

function requestOptions(model: string, effort: Effort | undefined) {
  const fallback = aiConfig().anthropicFallback && supportsDefaultFallback(model)
  return {
    ...(effort && supportsEffort(model) ? { effort } : {}),
    ...(fallback
      ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
      : { betas: [] as string[] }),
  }
}

/** System messages become the cached system prompt; the rest become turns starting with a user turn. */
function toAnthropic(messages: ChatMessage[]) {
  const system = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content ?? "")
    .join("\n\n")
  const turns: Anthropic.Beta.BetaMessageParam[] = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: m.content ?? "",
    }))
    .filter((m) => m.content !== "")
  if (turns[0]?.role === "assistant")
    turns.unshift({ role: "user", content: "(conversation start)" })
  return {
    // Stable per workspace, so it is a good cache prefix.
    system: system
      ? [{ type: "text" as const, text: system, cache_control: { type: "ephemeral" as const } }]
      : undefined,
    messages: turns,
  }
}

function wrap(err: unknown): never {
  if (err instanceof Anthropic.APIError) {
    throw new AIError(`Anthropic ${err.status ?? ""}: ${err.message}`.slice(0, 500), err.status)
  }
  throw err
}

function parseJson(text: string): unknown {
  const t = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```$/, "")
  try {
    return JSON.parse(t)
  } catch {
    const start = t.indexOf("{")
    const end = t.lastIndexOf("}")
    if (start >= 0 && end > start) return JSON.parse(t.slice(start, end + 1))
    throw new AIError(`Model did not return JSON: ${text.slice(0, 200)}`)
  }
}

function textOf(content: Anthropic.Beta.BetaContentBlock[]) {
  return content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
}

export async function anthropicJson(args: {
  model: string
  messages: ChatMessage[]
  schema: Record<string, unknown>
  maxTokens?: number
  effort?: Effort
  signal?: AbortSignal
}): Promise<unknown> {
  const { betas, effort, ...extra } = requestOptions(args.model, args.effort)
  try {
    const res = await getClient().beta.messages.create(
      {
        model: args.model,
        // Room for adaptive thinking on models where it is always on.
        max_tokens: Math.max(args.maxTokens ?? 0, 4096),
        ...toAnthropic(args.messages),
        output_config: {
          format: { type: "json_schema", schema: args.schema },
          ...(effort ? { effort } : {}),
        },
        betas,
        ...extra,
      },
      { signal: args.signal },
    )
    if (res.stop_reason === "refusal") throw new AIError("The model declined this request")
    // Structured outputs guarantee JSON on the Anthropic API; tolerate fences from proxies.
    return parseJson(textOf(res.content))
  } catch (err) {
    wrap(err)
  }
}

export async function anthropicText(args: {
  model: string
  messages: ChatMessage[]
  maxTokens?: number
  effort?: Effort
  signal?: AbortSignal
}): Promise<string> {
  const { betas, effort, ...extra } = requestOptions(args.model, args.effort)
  try {
    const res = await getClient().beta.messages.create(
      {
        model: args.model,
        max_tokens: Math.max(args.maxTokens ?? 0, 4096),
        ...toAnthropic(args.messages),
        ...(effort ? { output_config: { effort } } : {}),
        betas,
        ...extra,
      },
      { signal: args.signal },
    )
    if (res.stop_reason === "refusal") throw new AIError("The model declined this request")
    return textOf(res.content)
  } catch (err) {
    wrap(err)
  }
}

export async function* anthropicStream(args: {
  model: string
  messages: ChatMessage[]
  tools?: ToolDef[]
  maxTokens?: number
  effort?: Effort
  signal?: AbortSignal
}): AsyncGenerator<StreamEvent> {
  const { betas, effort, ...extra } = requestOptions(args.model, args.effort)
  const tools: Anthropic.Beta.BetaTool[] = (args.tools ?? []).map((t) => ({
    name: t.function.name,
    description: t.function.description,
    input_schema: t.function.parameters as Anthropic.Beta.BetaTool.InputSchema,
    eager_input_streaming: true,
  }))
  let stream
  try {
    stream = getClient().beta.messages.stream(
      {
        model: args.model,
        max_tokens: Math.max(args.maxTokens ?? 0, 16000),
        ...toAnthropic(args.messages),
        ...(tools.length ? { tools, tool_choice: { type: "auto" as const } } : {}),
        ...(effort ? { output_config: { effort } } : {}),
        betas,
        ...extra,
      },
      { signal: args.signal },
    )
  } catch (err) {
    wrap(err)
  }

  try {
    for await (const event of stream) {
      if (event.type === "content_block_start" && event.content_block.type === "fallback") {
        // The first model declined mid-stream and a fallback model continues: start the text over.
        yield { type: "reset" }
      } else if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        yield { type: "text", delta: event.delta.text }
      }
    }
    const final = await stream.finalMessage()
    if (final.stop_reason === "refusal") {
      yield { type: "refusal" }
    } else {
      for (const block of final.content) {
        if (block.type === "tool_use") {
          // The input is only a short internal note; parse defensively and never trust its shape.
          yield {
            type: "tool_call",
            name: block.name,
            arguments: JSON.stringify(block.input ?? {}),
          }
        }
      }
    }
    yield { type: "done", finishReason: final.stop_reason }
  } catch (err) {
    if ((err as Error).name === "AbortError" || args.signal?.aborted) return
    wrap(err)
  }
}

export async function anthropicModels(): Promise<string[]> {
  const ids: string[] = []
  for await (const m of getClient().models.list({ limit: 100 })) ids.push(m.id)
  return ids
}
