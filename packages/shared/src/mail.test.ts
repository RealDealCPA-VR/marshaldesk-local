// Run: tsx src/mail.test.ts
// Checks the Resend integration against a local stand-in for https://api.resend.com,
// and that SMTP is used when no Resend key is set.
import assert from "node:assert/strict"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { emailProvider, sendMail } from "./mail"

type Seen = {
  method?: string
  url?: string
  headers: Record<string, unknown>
  body: Record<string, unknown>
}
const seen: Seen[] = []
let fail = false
const server = createServer(async (req, res) => {
  let raw = ""
  for await (const c of req) raw += c
  seen.push({
    method: req.method,
    url: req.url,
    headers: req.headers,
    body: JSON.parse(raw || "{}"),
  })
  if (fail) {
    res.writeHead(422, { "content-type": "application/json" })
    res.end(
      JSON.stringify({ name: "validation_error", message: "The from address is not verified." }),
    )
    return
  }
  res.writeHead(200, { "content-type": "application/json" })
  res.end(JSON.stringify({ id: "re_test_123" }))
})
await new Promise<void>((r) => server.listen(0, r))
const port = (server.address() as AddressInfo).port

// No key: SMTP.
delete process.env.RESEND_API_KEY
assert.equal(emailProvider().kind, "smtp")

// With a key: Resend.
process.env.RESEND_API_KEY = "re_secret_key"
process.env.RESEND_API_URL = `http://127.0.0.1:${port}`
process.env.EMAIL_FROM = "Desk <desk@example.com>"
assert.equal(emailProvider().kind, "resend")

const out = await sendMail({
  to: "owner@example.com",
  subject: "A visitor is waiting for you",
  text: "plain",
  html: "<p>html</p>",
  idempotencyKey: "conv-1:handoff:member-1:1",
})
assert.equal(out.id, "re_test_123")
const req = seen[0]!
assert.equal(req.method, "POST")
assert.equal(req.url, "/emails")
assert.equal(req.headers.authorization, "Bearer re_secret_key")
assert.equal(req.headers["idempotency-key"], "conv-1:handoff:member-1:1")
assert.deepEqual(req.body, {
  from: "Desk <desk@example.com>",
  to: ["owner@example.com"],
  subject: "A visitor is waiting for you",
  text: "plain",
  html: "<p>html</p>",
})

// Resend errors surface with their message.
fail = true
await assert.rejects(
  sendMail({ to: "x@example.com", subject: "s", text: "t" }),
  /Resend 422: The from address is not verified/,
)

// EMAIL_PROVIDER=smtp wins over a present key.
process.env.EMAIL_PROVIDER = "smtp"
assert.equal(emailProvider().kind, "smtp")

server.close()
console.log(
  "mail ok: SMTP by default, Resend request shape, idempotency key, error surfacing, explicit override",
)
