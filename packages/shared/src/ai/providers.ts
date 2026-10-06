// Which API serves a model. A model setting is either a bare name, served by the default
// provider (AI_PROVIDER, normally your OpenAI-compatible gateway), or "provider:model":
//
//   fleet-fast                          -> openai-compatible (AI_BASE_URL)
//   anthropic:claude-opus-5-5           -> Anthropic Messages API (official SDK)
//   openai:gpt-5                        -> OpenAI API
//   gemini:gemini-2.5-flash             -> Google Gemini (its OpenAI-compatible endpoint)
//
// Each job (classify, answer, suggest, embeddings) can use a different provider.

export type ProviderId = "openai-compatible" | "openai" | "gemini" | "anthropic"

export const PROVIDERS: ProviderId[] = ["openai-compatible", "openai", "gemini", "anthropic"]

export type ResolvedModel = { provider: ProviderId; model: string; spec: string }

function env(name: string) {
  const v = process.env[name]
  return v && v.trim() !== "" ? v.trim() : undefined
}

export function defaultProvider(): ProviderId {
  const p = env("AI_PROVIDER")
  return p && (PROVIDERS as string[]).includes(p) ? (p as ProviderId) : "openai-compatible"
}

export function resolveModel(spec: string): ResolvedModel {
  const i = spec.indexOf(":")
  if (i > 0) {
    const prefix = spec.slice(0, i)
    if ((PROVIDERS as string[]).includes(prefix)) {
      return { provider: prefix as ProviderId, model: spec.slice(i + 1), spec }
    }
  }
  // A bare name (Ollama tags such as "qwen3-embedding:0.6b" contain ":" but no provider prefix).
  return { provider: defaultProvider(), model: spec, spec }
}

/** Where an OpenAI-compatible provider lives, and its key. Anthropic uses its own SDK. */
export function openAiCompatibleEndpoint(provider: Exclude<ProviderId, "anthropic">) {
  switch (provider) {
    case "openai":
      return {
        baseUrl: (env("OPENAI_BASE_URL") ?? "https://api.openai.com/v1").replace(/\/$/, ""),
        apiKey: env("OPENAI_API_KEY") ?? "",
        keyName: "OPENAI_API_KEY",
      }
    case "gemini":
      return {
        baseUrl: (
          env("GEMINI_BASE_URL") ?? "https://generativelanguage.googleapis.com/v1beta/openai"
        ).replace(/\/$/, ""),
        apiKey: env("GEMINI_API_KEY") ?? "",
        keyName: "GEMINI_API_KEY",
      }
    default:
      return {
        baseUrl: (env("AI_BASE_URL") ?? "http://100.66.161.52:4000/v1").replace(/\/$/, ""),
        apiKey: env("AI_API_KEY") ?? "",
        keyName: "AI_API_KEY",
      }
  }
}

export function providerLabel(provider: ProviderId) {
  return {
    "openai-compatible": "OpenAI-compatible gateway",
    openai: "OpenAI",
    gemini: "Google Gemini",
    anthropic: "Anthropic",
  }[provider]
}
