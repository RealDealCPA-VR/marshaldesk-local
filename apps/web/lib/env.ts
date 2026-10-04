import "server-only"

/** The origin visitors and owners use. Behind Caddy, this is the one public origin. */
export function publicUrl() {
  return (process.env.PUBLIC_URL ?? "http://localhost:8080").replace(/\/$/, "")
}

/** development: localhost is allowed for every workspace without being stored. production: never. */
export function isDevelopment() {
  return (process.env.APP_ENV ?? "development") !== "production"
}

export function realtimePublicUrl(requestOrigin?: string) {
  const configured = process.env.REALTIME_PUBLIC_URL
  const base = (configured || requestOrigin || publicUrl()).replace(/\/$/, "")
  return base.replace(/^http/, "ws")
}

export function jobsUrl() {
  return (process.env.JOBS_INTERNAL_URL ?? "http://localhost:4100").replace(/\/$/, "")
}

export function googleAuthEnabled() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
}
