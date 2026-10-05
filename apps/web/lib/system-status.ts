import "server-only"
import type { SystemStatus } from "@marshaldesk/shared"
import { aiConfig } from "@marshaldesk/shared/config"

// Can the agent reach its models? A broken gateway otherwise shows up only as
// "every question was handed off", which is hard to diagnose from the dashboard.

let cache: { at: number; value: SystemStatus } | null = null
const TTL_MS = 30_000

async function listModels(baseUrl: string, apiKey: string) {
  const res = await fetch(`${baseUrl}/models`, {
    headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {},
    signal: AbortSignal.timeout(4000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = (await res.json()) as { data?: { id: string }[] }
  return (data.data ?? []).map((m) => m.id)
}

function reason(err: unknown) {
  const e = err as Error & { cause?: { code?: string } }
  if (e.name === "TimeoutError") return "did not answer within 4 seconds"
  return e.cause?.code ?? e.message
}

async function checkAi(): Promise<SystemStatus["ai"]> {
  const cfg = aiConfig()
  try {
    const ids = await listModels(cfg.baseUrl, cfg.apiKey)
    const wanted = [...new Set(Object.values(cfg.models))]
    const missing = wanted.filter((m) => !ids.includes(m))
    if (ids.length > 0 && missing.length > 0) {
      return {
        ok: false,
        detail: `The gateway at ${cfg.baseUrl} is up, but it has no model named ${missing.join(", ")}. Set AI_MODEL_* in .env to one of: ${ids.slice(0, 8).join(", ")}.`,
      }
    }
    return { ok: true, detail: `Connected to ${cfg.baseUrl} (${wanted.join(", ")}).` }
  } catch (err) {
    return {
      ok: false,
      detail: `Cannot reach the AI gateway at ${cfg.baseUrl} (${reason(err)}). The agent hands every question to you until it is back. Check that the gateway machine is on and reachable, or change AI_BASE_URL in .env.`,
    }
  }
}

async function checkEmbeddings(): Promise<SystemStatus["embeddings"]> {
  const cfg = aiConfig().embedding
  try {
    const ids = await listModels(cfg.baseUrl, cfg.apiKey)
    const present = ids.some(
      (id) => id === cfg.model || id === `${cfg.model}:latest` || id.split(":")[0] === cfg.model,
    )
    if (ids.length > 0 && !present) {
      return {
        ok: false,
        detail: `The embedding model ${cfg.model} is not downloaded yet. It downloads on first start; check "docker compose logs embeddings-init".`,
      }
    }
    return { ok: true, detail: `Embeddings ready (${cfg.model}).` }
  } catch (err) {
    return {
      ok: false,
      detail: `Cannot reach the embedding service at ${cfg.baseUrl} (${reason(err)}). Sources cannot be processed and questions cannot be searched. Run "docker compose up -d embeddings".`,
    }
  }
}

export async function systemStatus(): Promise<SystemStatus> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value
  const [ai, embeddings] = await Promise.all([checkAi(), checkEmbeddings()])
  const value = { ai, embeddings, checkedAt: new Date() }
  cache = { at: Date.now(), value }
  return value
}
