export type ChatMessage =
  | { role: "system" | "user" | "assistant"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: unknown[] }

export type ToolDef = {
  type: "function"
  function: { name: string; description: string; parameters: Record<string, unknown> }
}

export type StreamEvent =
  | { type: "text"; delta: string }
  | { type: "tool_call"; name: string; arguments: string }
  /** The model declined (safety refusal). Treat like "cannot answer": hand off. */
  | { type: "refusal" }
  /** A fallback model took over mid-stream: discard the text received so far. */
  | { type: "reset" }
  | { type: "done"; finishReason: string | null }

export class AIError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = "AIError"
  }
}
