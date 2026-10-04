import "server-only"
import nodemailer from "nodemailer"

// Development: Mailpit catches every message (http://localhost:8025).
// Production: point SMTP_* at your own sender.
let transport: ReturnType<typeof nodemailer.createTransport> | undefined

function getTransport() {
  transport ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? "localhost",
    port: Number(process.env.SMTP_PORT ?? 1025),
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD ?? "" }
      : undefined,
  })
  return transport
}

export async function sendMail(args: { to: string; subject: string; text: string; html?: string }) {
  await getTransport().sendMail({
    from: process.env.SMTP_FROM ?? "MarshalDesk <no-reply@marshaldesk.local>",
    ...args,
  })
}

export function codeEmail(code: string, purpose: string) {
  return {
    subject: `${code} is your MarshalDesk code`,
    text: `Your MarshalDesk ${purpose} code is ${code}. It expires in 10 minutes.\n\nIf you did not ask for this, ignore this email.`,
    html: `<div style="font-family:system-ui,sans-serif;font-size:15px;color:#111">
<p>Your MarshalDesk ${purpose} code:</p>
<p style="font-size:28px;letter-spacing:6px;font-weight:600;margin:16px 0">${code}</p>
<p style="color:#555">It expires in 10 minutes. If you did not ask for this, ignore this email.</p></div>`,
  }
}
