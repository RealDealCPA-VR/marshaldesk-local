import "server-only"
import { db, type EmailNotifications } from "@marshaldesk/db"
import { escapeHtml, layout, sendMail } from "./mail"
import { publicUrl } from "./env"

// Email alerts when visitors write in the widget. Each member chooses:
//   all       new conversations, handoffs, and visitor replies while a person is handling it
//   handoffs  only when a conversation is waiting for a person
//   off       nothing
// Follow-up messages are throttled per conversation; handoffs always send.
// A failed email is logged and never affects the chat.

const THROTTLE_MS = Number(process.env.EMAIL_THROTTLE_MINUTES ?? 10) * 60_000

export type AlertKind = "new_conversation" | "handoff" | "visitor_reply"

const WANTS: Record<AlertKind, EmailNotifications[]> = {
  new_conversation: ["all"],
  handoff: ["all", "handoffs"],
  visitor_reply: ["all"],
}

const HANDOFF_REASON: Record<string, string> = {
  visitor_requested: "The visitor asked for a person.",
  no_relevant_knowledge: "The question is not covered by your knowledge base.",
  cannot_answer: "The agent could not answer from your sources.",
  agent_off: "The agent is off or has no ready sources.",
  agent_error: "The agent could not reach its AI models.",
}

function place(v: { city: string | null; region: string | null; country: string | null }) {
  return v.city ?? v.region ?? v.country ?? null
}

export async function notifyVisitorActivity(args: {
  conversationId: string
  kind: AlertKind
  /** The visitor's message to quote; for handoffs, the latest one is used. */
  messageBody?: string
}) {
  try {
    const c = await db.conversation.findUnique({
      where: { id: args.conversationId },
      include: { workspace: true, visitor: true },
    })
    if (!c) return
    // The owner chatting in "Test your agent" does not need an email about it.
    if (c.visitor.currentPage === "Dashboard test chat") return

    const now = Date.now()
    if (
      args.kind === "visitor_reply" &&
      c.lastEmailedAt &&
      now - c.lastEmailedAt.getTime() < THROTTLE_MS
    ) {
      return
    }

    const recipients = await db.member.findMany({
      where: { workspaceId: c.workspaceId, emailNotifications: { in: WANTS[args.kind] } },
      include: { user: { select: { email: true, emailVerified: true } } },
    })
    const to = recipients.filter((m) => m.user.emailVerified)
    if (to.length === 0) return

    const body =
      args.messageBody ??
      (
        await db.message.findFirst({
          where: { conversationId: c.id, role: "visitor" },
          orderBy: { createdAt: "desc" },
          select: { body: true },
        })
      )?.body ??
      ""
    const where = place(c.visitor)
    const who = where ? `A visitor from ${where}` : "A visitor"
    const subject =
      args.kind === "handoff"
        ? `${who} is waiting for you`
        : args.kind === "new_conversation"
          ? `New conversation: ${who.toLowerCase()} on ${c.workspace.name}`
          : `${who} replied`
    const lead =
      args.kind === "handoff"
        ? (HANDOFF_REASON[c.handoffReason ?? ""] ?? "The conversation was handed to your team.")
        : args.kind === "new_conversation"
          ? c.state === "ai"
            ? "Your agent is answering. You can take over at any time."
            : "Nobody has replied yet."
          : "They wrote again in a conversation your team is handling."
    const url = `${publicUrl()}/dashboard/inbox?c=${c.id}`
    const details = [
      where && `Location: ${where}`,
      c.visitor.currentPage && `Page: ${c.visitor.currentPage}`,
      c.visitor.language && `Language: ${c.visitor.language}`,
    ].filter(Boolean) as string[]

    await db.conversation.update({ where: { id: c.id }, data: { lastEmailedAt: new Date() } })

    await Promise.all(
      to.map((m) =>
        sendMail({
          to: m.user.email,
          subject,
          idempotencyKey: `${c.id}:${args.kind}:${m.id}:${Math.floor(now / 60_000)}`,
          text: `${lead}\n\n"${body}"\n\n${details.join("\n")}\n\nOpen the conversation: ${url}\n\nChange these emails in MarshalDesk under Settings.`,
          html: layout({
            title: subject,
            body: `<p>${escapeHtml(lead)}</p>
<blockquote style="margin:16px 0;padding:12px 16px;background:#f4f4f5;border-radius:8px;white-space:pre-wrap">${escapeHtml(body.slice(0, 2000))}</blockquote>
${details.length ? `<p style="color:#52525b;font-size:14px">${details.map(escapeHtml).join("<br>")}</p>` : ""}`,
            action: { label: "Open the conversation", url },
            footer: `You get these because your email alerts are set to "${m.emailNotifications === "all" ? "everything" : "handoffs only"}". Change them in MarshalDesk under Settings.`,
          }),
        }).catch((err) =>
          console.warn(`[notify] email to member ${m.id} failed:`, (err as Error).message),
        ),
      ),
    )
  } catch (err) {
    console.warn("[notify] failed:", (err as Error).message)
  }
}
