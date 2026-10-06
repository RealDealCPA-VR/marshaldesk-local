// Product models and retrieval rules. These are the models inside MarshalDesk,
// not the models that write the code. Swap them with env vars, not code edits.

function env(name: string, fallback: string) {
  const v = process.env[name]
  return v && v.trim() !== "" ? v.trim() : fallback
}

export type Effort = "low" | "medium" | "high"

export function aiConfig() {
  return {
    // Chat models. A bare name uses AI_PROVIDER (default: the OpenAI-compatible gateway at
    // AI_BASE_URL); "anthropic:", "openai:" or "gemini:" picks a frontier lab API per job.
    // See ai/providers.ts.
    baseUrl: env("AI_BASE_URL", "http://100.66.161.52:4000/v1").replace(/\/$/, ""),
    apiKey: process.env.AI_API_KEY ?? "",
    models: {
      classify: env("AI_MODEL_CLASSIFY", "fleet-fast"),
      answer: env("AI_MODEL_ANSWER", "fleet-fast"),
      suggest: env("AI_MODEL_SUGGEST", "fleet"),
    },
    // Reasoning effort per job, for providers that support it (Anthropic, OpenAI reasoning models).
    // Low keeps the first answer token fast; suggested questions can afford more.
    effort: {
      classify: env("AI_EFFORT_CLASSIFY", "low") as Effort,
      answer: env("AI_EFFORT_ANSWER", "low") as Effort,
      suggest: env("AI_EFFORT_SUGGEST", "medium") as Effort,
    },
    // Anthropic: on a policy refusal, let the API re-run the request on a fallback model.
    anthropicFallback: env("ANTHROPIC_REFUSAL_FALLBACK", "default") !== "off",
    // Embeddings: a separate OpenAI-compatible endpoint (bundled Ollama by default), or
    // "openai:text-embedding-3-small" / "gemini:gemini-embedding-001" to use those APIs.
    // Anthropic has no embeddings endpoint.
    embedding: {
      baseUrl: env("EMBEDDING_BASE_URL", "http://localhost:11434/v1").replace(/\/$/, ""),
      apiKey: process.env.EMBEDDING_API_KEY ?? "",
      model: env("EMBEDDING_MODEL", "qwen3-embedding:0.6b"),
      dimensions: Number(env("EMBEDDING_DIMENSIONS", "1024")),
      queryInstruction: env(
        "EMBEDDING_QUERY_INSTRUCTION",
        "Given a customer support question, retrieve passages from the knowledge base that answer it",
      ),
    },
    timeoutMs: Number(env("AI_TIMEOUT_MS", "60000")),
  }
}

export const RETRIEVAL = {
  topK: 5,
  /** Best chunk must reach this cosine similarity, or the agent hands off with no_relevant_knowledge. */
  minBestSimilarity: Number(process.env.RETRIEVAL_MIN_BEST ?? 0.5),
  /** Other chunks at or above this similarity join the context. */
  minContextSimilarity: Number(process.env.RETRIEVAL_MIN_CONTEXT ?? 0.4),
  historyMessages: 10,
  /** A follow-up of this many words or fewer is also embedded together with the previous visitor question. */
  followUpMaxWords: 6,
  /** Do not publish the stream until this many characters have arrived. */
  streamHoldChars: 40,
} as const

export const CHUNKING = {
  targetTokens: 800,
  overlapTokens: 100,
  charsPerToken: 3.5,
} as const

export const IDLE_AUTO_CLOSE_HOURS = 24
