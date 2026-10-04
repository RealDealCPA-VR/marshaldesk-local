import type { ConversationState, Visitor } from "@marshaldesk/shared"

export const STATE_LABEL: Record<ConversationState, string> = {
  ai: "Agent",
  waiting: "Waiting",
  human: "You",
  closed: "Closed",
}

/** Color has a job: it marks conversation state, nothing else. */
export const STATE_CLASS: Record<ConversationState, string> = {
  ai: "border-state-ai/40 text-state-ai",
  waiting: "border-state-waiting/50 text-state-waiting",
  human: "border-state-human/50 text-state-human",
  closed: "border-state-closed/40 text-state-closed",
}

export const HANDOFF_REASON: Record<string, string> = {
  visitor_requested: "Visitor asked for a person",
  no_relevant_knowledge: "Not covered by the knowledge base",
  cannot_answer: "Agent could not answer from the sources",
  agent_off: "Agent off or no ready sources",
  agent_error: "Agent error",
}

export function visitorLabel(v: Visitor) {
  const place = v.city ?? v.region ?? v.country
  return place ? `Visitor from ${place}` : "Visitor"
}

export function relativeTime(date: Date | string) {
  const d = typeof date === "string" ? new Date(date) : date
  const diff = (Date.now() - d.getTime()) / 1000
  if (diff < 45) return "now"
  if (diff < 3600) return `${Math.round(diff / 60)}m`
  if (diff < 86400) return `${Math.round(diff / 3600)}h`
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

export function visitorLocalTime(timezone: string | null) {
  if (!timezone) return null
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
      timeZone: timezone,
    }).format(new Date())
  } catch {
    return null
  }
}
