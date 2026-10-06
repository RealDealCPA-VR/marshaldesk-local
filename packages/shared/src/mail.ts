// Outgoing email: Resend's API when RESEND_API_KEY is set, otherwise SMTP
// (Mailpit in local development catches everything at http://localhost:8025).
// Used for sign-in codes, magic links, team invitations and new-conversation alerts.
import nodemailer from "nodemailer"

export type Mail = {
  to: string | string[]
  subject: string
  text: string
  html?: string
  replyTo?: string
  /** Resend de-duplicates retries that carry the same key. */
  idempotencyKey?: string
}

function env(name: string) {
  const v = process.env[name]
  return v && v.trim() !== "" ? v.trim() : undefined
}

export function emailProvider() {
  const from = env("EMAIL_FROM") ?? env("SMTP_FROM") ?? "MarshalDesk <no-reply@marshaldesk.local>"
  const choice = env("EMAIL_PROVIDER") ?? "auto"
  if (choice === "resend" || (choice === "auto" && env("RESEND_API_KEY"))) {
    return {
      kind: "resend" as const,
      from,
      apiKey: env("RESEND_API_KEY") ?? "",
      apiUrl: (env("RESEND_API_URL") ?? "https://api.resend.com").replace(/\/$/, ""),
    }
  }
  return {
    kind: "smtp" as const,
    from,
    host: env("SMTP_HOST") ?? "localhost",
    port: Number(env("SMTP_PORT") ?? 1025),
    secure: env("SMTP_SECURE") === "true",
    user: env("SMTP_USER"),
    password: env("SMTP_PASSWORD") ?? "",
  }
}

let transport: ReturnType<typeof nodemailer.createTransport> | undefined
let transportKey = ""

export async function sendMail(mail: Mail): Promise<{ id: string | null }> {
  const p = emailProvider()
  const to = Array.isArray(mail.to) ? mail.to : [mail.to]

  if (p.kind === "resend") {
    if (!p.apiKey) throw new Error("EMAIL_PROVIDER=resend needs RESEND_API_KEY")
    const res = await fetch(`${p.apiUrl}/emails`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${p.apiKey}`,
        "content-type": "application/json",
        ...(mail.idempotencyKey ? { "idempotency-key": mail.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: p.from,
        to,
        subject: mail.subject,
        text: mail.text,
        ...(mail.html ? { html: mail.html } : {}),
        ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    })
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string }
    if (!res.ok) throw new Error(`Resend ${res.status}: ${body.message ?? "send failed"}`)
    return { id: body.id ?? null }
  }

  const key = `${p.host}:${p.port}:${p.user ?? ""}`
  if (!transport || key !== transportKey) {
    transport = nodemailer.createTransport({
      host: p.host,
      port: p.port,
      secure: p.secure,
      auth: p.user ? { user: p.user, pass: p.password } : undefined,
    })
    transportKey = key
  }
  const info = await transport.sendMail({
    from: p.from,
    to,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
    replyTo: mail.replyTo,
  })
  return { id: info.messageId ?? null }
}

// ---------- Templates ----------

export function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

/** A plain, readable layout that works in every mail client. */
export function layout(args: {
  title: string
  body: string
  action?: { label: string; url: string }
  footer?: string
}) {
  const button = args.action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(args.action.url)}" style="display:inline-block;background:#18181b;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600">${escapeHtml(args.action.label)}</a></p>`
    : ""
  return `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.55;color:#18181b;max-width:560px;margin:0 auto;padding:24px">
<p style="font-weight:600;margin:0 0 16px">MarshalDesk</p>
<h1 style="font-size:20px;margin:0 0 12px">${escapeHtml(args.title)}</h1>
${args.body}
${button}
<p style="color:#71717a;font-size:13px;margin-top:32px">${args.footer ?? "You are receiving this because you are a member of a MarshalDesk workspace."}</p>
</div>`
}

export function codeEmail(code: string, purpose: string) {
  return {
    subject: `${code} is your MarshalDesk code`,
    text: `Your MarshalDesk ${purpose} code is ${code}. It expires in 10 minutes.\n\nIf you did not ask for this, ignore this email.`,
    html: layout({
      title: `Your ${purpose} code`,
      body: `<p style="font-size:28px;letter-spacing:6px;font-weight:600;margin:16px 0">${escapeHtml(code)}</p><p style="color:#52525b">It expires in 10 minutes.</p>`,
      footer: "If you did not ask for this, ignore this email.",
    }),
  }
}
