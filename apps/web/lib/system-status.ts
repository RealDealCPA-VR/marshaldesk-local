import "server-only"
import type { SystemStatus } from "@marshaldesk/shared"
import { listModels, providerLabel, resolveModel, type ProviderId } from "@marshaldesk/shared/ai"
import { aiConfig } from "@marshaldesk/shared/config"
import { emailProvider } from "@marshaldesk/shared/mail"

// Can the agent reach its models, and can email go out? A broken gateway otherwise shows up
// only as "every question was handed off", which is hard to diagnose from the dashboard.

let cache: { at: number; value: SystemStatus } | null = null
const TTL_MS = 30_000

function reason(err: unknown) {
  const e = err as Error & { cause?: { code?: string }; status?: number }
  if (e.name === "TimeoutError") return "did not answer within 5 seconds"
  if (e.status === 401 || e.status === 403) return "the API key was rejected"
  return e.cause?.code ?? e.message
}

function hasModel(ids: string[], model: string) {
  return ids.some((id) => id === model || id === `${model}:latest` || id.split(":")[0] === model)
}

async function checkAi(): Promise<SystemStatus["ai"]> {
  const cfg = aiConfig()
  // Group the three jobs by provider, so each provider is called once.
  const byProvider = new Map<ProviderId, Set<string>>()
  for (const spec of Object.values(cfg.models)) {
    const { provider, model } = resolveModel(spec)
    if (!byProvider.has(provider)) byProvider.set(provider, new Set())
    byProvider.get(provider)!.add(model)
  }
  const problems: string[] = []
  const ok: string[] = []
  await Promise.all(
    [...byProvider].map(async ([provider, models]) => {
      const label = providerLabel(provider)
      try {
        const ids = await listModels(provider)
        const missing = [...models].filter((m) => !hasModel(ids, m))
        if (ids.length > 0 && missing.length > 0) {
          problems.push(
            `${label} has no model named ${missing.join(", ")}. Available: ${ids.slice(0, 8).join(", ")}.`,
          )
        } else {
          ok.push(`${label} (${[...models].join(", ")})`)
        }
      } catch (err) {
        const where = provider === "openai-compatible" ? ` at ${cfg.baseUrl}` : ""
        problems.push(`Cannot reach ${label}${where}: ${reason(err)}.`)
      }
    }),
  )
  if (problems.length) {
    return {
      ok: false,
      detail: `${problems.join(" ")} The agent hands every question to you until this is fixed. Check the AI_* settings and API keys in .env.`,
    }
  }
  return { ok: true, detail: `Connected to ${ok.join(" and ")}.` }
}

async function checkEmbeddings(): Promise<SystemStatus["embeddings"]> {
  const cfg = aiConfig().embedding
  const { provider, model } = resolveModel(cfg.model)
  const prefixed = cfg.model.startsWith(`${provider}:`)
  try {
    if (provider === "anthropic") throw new Error("Anthropic has no embeddings API")
    const ids = await listModels(prefixed ? provider : "openai-compatible", !prefixed)
    if (ids.length > 0 && !hasModel(ids, model)) {
      return {
        ok: false,
        detail: prefixed
          ? `${providerLabel(provider)} has no embedding model named ${model}.`
          : `The embedding model ${model} is not downloaded yet. It downloads on first start; check "docker compose logs embeddings-init".`,
      }
    }
    return { ok: true, detail: `Embeddings ready (${cfg.model}).` }
  } catch (err) {
    return {
      ok: false,
      detail: `Cannot reach the embedding service for ${cfg.model} (${reason(err)}). Sources cannot be processed and questions cannot be searched.`,
    }
  }
}

function checkEmail(): SystemStatus["email"] {
  const p = emailProvider()
  return {
    ok: true,
    detail:
      p.kind === "resend"
        ? `Email is sent through Resend from ${p.from}.`
        : `Email is sent through SMTP (${p.host}:${p.port}) from ${p.from}.${p.host === "mailpit" || p.host === "localhost" ? " Locally that is Mailpit, so nothing leaves this machine." : ""}`,
  }
}

export async function systemStatus(): Promise<SystemStatus> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value
  const [ai, embeddings] = await Promise.all([checkAi(), checkEmbeddings()])
  const value = { ai, embeddings, email: checkEmail(), checkedAt: new Date() }
  cache = { at: Date.now(), value }
  return value
}
