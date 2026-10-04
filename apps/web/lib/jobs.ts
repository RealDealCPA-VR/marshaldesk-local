import "server-only"
import { jobsUrl } from "./env"

/** Calls the jobs service on the internal network. Failures are logged; the sweeper retries stuck sources. */
export async function callJobs(path: string, body: Record<string, unknown>) {
  try {
    const res = await fetch(`${jobsUrl()}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-jobs-secret": process.env.JOBS_SECRET ?? "",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    })
    if (!res.ok) console.warn(`[jobs] ${path} -> ${res.status}`)
  } catch (err) {
    console.warn(`[jobs] ${path} failed:`, (err as Error).message)
  }
}
