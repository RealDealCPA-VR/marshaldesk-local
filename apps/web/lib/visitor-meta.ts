import "server-only"
import { UAParser } from "ua-parser-js"

// Visitors stay anonymous. Approximate location, local time, language, device,
// browser and current page are captured. The raw IP address is never stored.
//
// Location: when a proxy in front of the app supplies geo headers (Cloudflare
// Tunnel adds cf-ipcountry; Vercel-style x-vercel-ip-* also work), they are used.
// Otherwise the region is approximated from the browser's IANA time zone.

export function deviceFromUserAgent(ua: string | null) {
  if (!ua) return { browser: null, os: null, device: null }
  const r = new UAParser(ua).getResult()
  const browser = [r.browser.name, r.browser.major].filter(Boolean).join(" ") || null
  const os = [r.os.name, r.os.version].filter(Boolean).join(" ") || null
  const device =
    r.device.type === "mobile" ? "Mobile" : r.device.type === "tablet" ? "Tablet" : "Desktop"
  return { browser, os, device }
}

function header(h: Headers, ...names: string[]) {
  for (const n of names) {
    const v = h.get(n)
    if (v && v !== "XX") return decodeURIComponent(v)
  }
  return null
}

export function geoFromHeaders(h: Headers, timezone?: string | null) {
  const country = header(h, "x-vercel-ip-country", "cf-ipcountry", "x-geo-country")
  const region = header(h, "x-vercel-ip-country-region", "cf-region", "x-geo-region")
  const city = header(h, "x-vercel-ip-city", "cf-ipcity", "x-geo-city")
  if (country || city) return { country, region, city }
  return approximateFromTimezone(timezone)
}

/** "Europe/Berlin" -> region Europe, city Berlin. Good enough for "approximate location". */
export function approximateFromTimezone(timezone?: string | null) {
  if (!timezone || !timezone.includes("/")) return { country: null, region: null, city: null }
  const [area, ...rest] = timezone.split("/")
  const city = rest.at(-1)?.replace(/_/g, " ") ?? null
  return { country: null, region: area ?? null, city }
}

export function primaryLanguage(tag?: string | null) {
  if (!tag) return null
  return tag.split(",")[0]?.trim().slice(0, 35) || null
}
