import "server-only"
import { isDevelopment } from "./env"

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"])

export function hostOf(origin: string | null | undefined): string | null {
  if (!origin) return null
  try {
    return new URL(origin).hostname.toLowerCase()
  } catch {
    return null
  }
}

export function isLocalHost(host: string) {
  return LOCAL_HOSTS.has(host) || host.endsWith(".localhost")
}

/**
 * Is the widget allowed on this host? Allowed domains are empty by default.
 * In development, localhost is allowed for every workspace without being stored.
 * Production never implies localhost.
 */
export function isHostAllowed(host: string | null, allowedDomains: string[]) {
  if (!host) return false
  if (isLocalHost(host)) return isDevelopment() || allowedDomains.some((d) => isLocalHost(d))
  return allowedDomains.some((d) => {
    if (d.startsWith("*.")) {
      const base = d.slice(2)
      return host === base || host.endsWith(`.${base}`)
    }
    return host === d || host === `www.${d}`
  })
}

/** Origins for the widget page's frame-ancestors CSP. */
export function frameAncestors(allowedDomains: string[]) {
  const list = new Set<string>()
  for (const d of allowedDomains) {
    list.add(`https://${d}`)
    list.add(`http://${d}`)
    if (!d.startsWith("*.")) {
      list.add(`https://www.${d}`)
    }
  }
  if (isDevelopment()) {
    list.add("http://localhost:*")
    list.add("http://127.0.0.1:*")
  }
  list.add("'self'")
  return [...list].join(" ")
}
