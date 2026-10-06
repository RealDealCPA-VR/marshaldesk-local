// Browser walk-through with headless Chromium: the real UI, signed in, plus the widget
// embedded on the demo business site (a different origin). Saves screenshots.
//
//   BASE_URL=http://localhost:8080 DEMO_URL=http://localhost:8090 SHOTS=./shots pnpm --filter @marshaldesk/e2e ui
import { mkdirSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { chromium, type Frame, type Page } from "playwright"

const here = dirname(fileURLToPath(import.meta.url))
const BASE = (process.env.BASE_URL ?? "http://localhost:8080").replace(/\/$/, "")
const DEMO = (process.env.DEMO_URL ?? "http://localhost:8090").replace(/\/$/, "")
const MAILPIT = (process.env.MAILPIT_URL ?? "http://localhost:8025").replace(/\/$/, "")
const SHOTS = process.env.SHOTS ?? join(here, "shots")
mkdirSync(SHOTS, { recursive: true })

const failures: string[] = []
const consoleErrors: string[] = []
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function step(name: string, fn: () => Promise<void>) {
  try {
    await fn()
    console.log(`PASS  ${name}`)
  } catch (err) {
    failures.push(`${name}: ${(err as Error).message.split("\n")[0]}`)
    console.log(`FAIL  ${name} — ${(err as Error).message.split("\n")[0]}`)
  }
}

async function shot(page: Page, name: string) {
  await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: false })
}

async function otpFor(email: string) {
  for (let i = 0; i < 30; i++) {
    const r = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)
    const m = ((await r.json()) as { messages?: { Subject: string }[] }).messages?.find((x) =>
      /^\d{6} is your/.test(x.Subject),
    )
    if (m) return m.Subject.slice(0, 6)
    await sleep(1000)
  }
  throw new Error("no OTP email")
}

function watch(page: Page, label: string) {
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(`[${label}] ${msg.text().slice(0, 200)}`)
  })
  page.on("pageerror", (err) =>
    consoleErrors.push(`[${label}] pageerror ${err.message.slice(0, 200)}`),
  )
}

async function main() {
  const browser = await chromium.launch()
  const desktop = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: "light",
  })
  const page = await desktop.newPage()
  watch(page, "owner")
  const email = `ui+${Date.now()}@example.com`
  let workspaceId = ""

  await step("Landing page (desktop + mobile)", async () => {
    await page.goto(BASE)
    await page.getByRole("heading", { name: "Stop living in your support inbox." }).waitFor()
    await sleep(900)
    await shot(page, "01-landing-desktop")
    const mobile = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })
    const m = await mobile.newPage()
    watch(m, "mobile")
    await m.goto(BASE)
    await m.getByRole("button", { name: "Open menu" }).click()
    await m.getByRole("link", { name: "Get started" }).waitFor()
    await shot(m, "02-landing-mobile-nav")
    await mobile.close()
  })

  await step("Sign up with email, verify the code, name the business", async () => {
    await page.goto(`${BASE}/auth/sign-up`)
    await page.getByLabel("Name").fill("Uma Owner")
    await page.getByLabel("Email").fill(email)
    await page.getByLabel("Password", { exact: true }).fill("correct-horse-battery")
    await shot(page, "03-sign-up")
    await page.getByRole("button", { name: "Create account" }).click()
    await page.getByRole("heading", { name: "Check your email" }).waitFor()
    await shot(page, "04-otp")
    await page.keyboard.type(await otpFor(email))
    await page.waitForURL(/\/onboarding/, { timeout: 20_000 })
    await page.getByLabel("Business name").fill("Northwind Outfitters")
    await shot(page, "05-onboarding")
    await page.getByRole("button", { name: "Continue" }).click()
    await page.waitForURL(/\/dashboard(\?|$)/, { timeout: 20_000 })
    // First run: the checklist, and the knowledge base is the open tab.
    await page.getByRole("heading", { name: "Get set up" }).waitFor()
    await page.getByRole("heading", { name: "Knowledge base" }).waitFor()
    await page.getByText("0 of 4 done").waitFor()
    await shot(page, "05b-first-run")
    workspaceId = (await page.evaluate(() => fetch("/api/v1/workspace").then((r) => r.json()))).id
  })

  await step("Knowledge base: upload, watch it become ready, preview chunks", async () => {
    await page.getByRole("tab", { name: "Knowledge base" }).click()
    await page
      .locator('input[type="file"]')
      .setInputFiles(join(here, "../../scripts/fixtures/northwind-help.md"))
    await page.getByText("Ready", { exact: true }).waitFor({ timeout: 120_000 })
    await sleep(600)
    await shot(page, "07-knowledge-ready")
    await page.getByRole("button", { name: "Preview chunks" }).first().click()
    await page.getByText(/Chunk 1 ·/).waitFor()
    await shot(page, "08-chunks")
    await page.keyboard.press("Escape")
    // Suggested questions arrive a few seconds after ingest.
    for (let i = 0; i < 40; i++) {
      const ws = await page.evaluate(() => fetch("/api/v1/workspace").then((r) => r.json()))
      if (ws.suggestedQuestions.length) break
      await sleep(2000)
    }
  })

  await step("Test your agent from the dashboard", async () => {
    await page.getByText("Your agent can answer now.").waitFor({ timeout: 30_000 })
    await shot(page, "07b-ready-callout")
    await page.getByRole("button", { name: "Test your agent" }).first().click()
    const handle = await page.waitForSelector("iframe[title='Test your agent']", {
      timeout: 15_000,
    })
    const tf = (await handle.contentFrame())!
    const input = tf.getByPlaceholder("Write a message…")
    await input.waitFor({ timeout: 20_000 })
    await input.fill("How do I reset my password?")
    await input.press("Enter")
    await tf
      .getByText(/Forgot password/i)
      .first()
      .waitFor({ timeout: 90_000 })
    await sleep(1200)
    await shot(page, "07c-test-agent")
    await page.keyboard.press("Escape")
    await page.getByText("2 of 4 done").waitFor({ timeout: 15_000 })
  })

  await step("Home: widget settings with live preview and autosave", async () => {
    await page.getByRole("tab", { name: "Widget" }).click()
    await page.getByLabel("Greeting").waitFor()
    await page.getByLabel("Greeting").fill("Hi! Ask us about orders, shipping or returns.")
    await page.getByRole("button", { name: "Use #16a34a" }).click()
    await page.getByText("Saved").waitFor({ timeout: 10_000 })
    await shot(page, "06-home-widget")
    await page.reload()
    await page.getByLabel("Greeting").waitFor()
    const greeting = await page.getByLabel("Greeting").inputValue()
    if (!greeting.startsWith("Hi! Ask us"))
      throw new Error(`greeting did not survive reload: ${greeting}`)
    await page.getByText("3 of 4 done").waitFor({ timeout: 15_000 })
  })

  await step("Install tab shows a highlighted snippet", async () => {
    await page.getByRole("tab", { name: "Install" }).click()
    await page.getByText("Copy snippet").waitFor()
    await page.getByRole("tab", { name: "Install", selected: true }).waitFor()
    await page.getByRole("tab", { name: "WordPress" }).click()
    await page.getByText(/WPCode/).waitFor()
    await sleep(400)
    await shot(page, "09-install")
  })

  // ---------- The widget on a different origin ----------
  const visitorCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const site = await visitorCtx.newPage()
  watch(site, "visitor")
  let frame: Frame | null = null

  await step("Widget loads on the demo business site and answers from the docs", async () => {
    await site.goto(`${DEMO}/?ws=${workspaceId}&app=${encodeURIComponent(BASE)}`)
    const handle = await site.waitForSelector("iframe[title='Chat']", {
      state: "visible",
      timeout: 20_000,
    })
    frame = await handle.contentFrame()
    if (!frame) throw new Error("no frame")
    await sleep(500)
    await shot(site, "10-demo-site-closed")
    await frame.getByRole("button", { name: /Chat with/ }).click()
    await frame
      .getByRole("button", { name: "How do I reset my password?" })
      .or(frame.getByPlaceholder("Write a message…"))
      .first()
      .waitFor()
    await sleep(400)
    await shot(site, "11-widget-open")
    await frame.getByPlaceholder("Write a message…").fill("How long does standard shipping take?")
    await frame.getByPlaceholder("Write a message…").press("Enter")
    await frame
      .getByText(/business days/)
      .first()
      .waitFor({ timeout: 90_000 })
    await sleep(1500)
    await shot(site, "12-widget-answer")
  })

  await step("Inbox: the conversation, visitor details, how the agent handled it", async () => {
    await page.goto(`${BASE}/dashboard/inbox`)
    await page
      .getByRole("button", { name: /Visitor from/ })
      .first()
      .click()
    await page.waitForURL(/c=/)
    await page.getByText("How the agent handled this").first().click()
    await page.getByText("Classified as").waitFor()
    await shot(page, "13-inbox-thread")
  })

  await step("Ask for a person: waiting; owner reply appears in the widget live", async () => {
    const f = frame!
    await f.getByPlaceholder("Write a message…").fill("Can I talk to a real person?")
    await f.getByPlaceholder("Write a message…").press("Enter")
    await f.getByText(/connecting you with the team/).waitFor({ timeout: 60_000 })
    await page.getByText(/Waiting for you/).waitFor({ timeout: 20_000 })
    // The visitor minimizes the chat; the reply shows up as a count on the launcher.
    await f.getByRole("button", { name: "Minimize chat" }).click()
    await page
      .getByLabel("Reply", { exact: true })
      .fill("Hi, this is Uma from the team. How can I help?")
    await page.keyboard.press("Enter")
    await f.getByRole("button", { name: /1 new/ }).waitFor({ timeout: 15_000 })
    await sleep(300)
    await shot(site, "14a-widget-unread")
    await f.getByRole("button", { name: /1 new/ }).click()
    await f
      .getByText("Hi, this is Uma from the team.", { exact: false })
      .waitFor({ timeout: 15_000 })
    await shot(site, "14-widget-owner-reply")
    await shot(page, "15-inbox-human")
  })

  await step("Dark mode dashboard", async () => {
    const dark = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: "dark",
      storageState: await desktop.storageState(),
    })
    const d = await dark.newPage()
    watch(d, "dark")
    await d.goto(`${BASE}/dashboard/inbox`)
    await d
      .getByRole("button", { name: /Visitor from/ })
      .first()
      .click()
    await d.waitForURL(/c=/)
    await d.getByLabel("Reply", { exact: true }).waitFor()
    await d.getByText("Hi, this is Uma").last().waitFor()
    await shot(d, "16-inbox-dark")
    await d.goto(`${BASE}/dashboard?tab=widget`)
    await d.getByRole("heading", { name: "Widget" }).waitFor()
    await shot(d, "17-home-dark")
    await dark.close()
  })

  await step("Mobile widget fills the screen", async () => {
    const mobile = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })
    const m = await mobile.newPage()
    await m.goto(`${DEMO}/?ws=${workspaceId}&app=${encodeURIComponent(BASE)}`)
    const handle = await m.waitForSelector("iframe[title='Chat']", {
      state: "visible",
      timeout: 20_000,
    })
    const mf = (await handle.contentFrame())!
    await mf.getByRole("button", { name: /Chat with/ }).tap()
    await mf.getByPlaceholder(/Write a message/).waitFor()
    await sleep(400)
    await shot(m, "18-widget-mobile")
    // A person, before writing anything.
    await mf.getByRole("button", { name: "Talk to a person" }).tap()
    await mf.getByText(/connecting you with the team/).waitFor({ timeout: 20_000 })
    await mobile.close()
  })

  await step("Forgot password: reset with an emailed code, land signed in", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const p = await ctx.newPage()
    watch(p, "reset")
    await p.goto(`${BASE}/auth/sign-in`)
    await p.getByLabel("Email").fill(email)
    await p.getByRole("button", { name: "Forgot password?" }).click()
    const count = async () => {
      const r = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)
      const d = (await r.json()) as {
        messages: { Subject: string }[]
        messages_count?: number
        total?: number
      }
      return { n: d.messages_count ?? d.total ?? 0, newest: d.messages[0]?.Subject ?? "" }
    }
    const before = (await count()).n
    await p.getByRole("button", { name: "Send code" }).click()
    await p.getByLabel("New password").waitFor()
    let code = ""
    for (let i = 0; i < 30 && !code; i++) {
      const c = await count()
      if (c.n > before) code = c.newest.slice(0, 6)
      else await sleep(1000)
    }
    if (!code) throw new Error("no reset code")
    await p.keyboard.type(code)
    await p.getByLabel("New password").fill("another-strong-password")
    await shot(p, "19-reset-password")
    await p.getByRole("button", { name: "Set new password and sign in" }).click()
    await p.waitForURL(/\/dashboard/, { timeout: 20_000 })
    await ctx.close()
  })

  let inviteLink = ""
  const mateEmail = `uimate+${Date.now()}@example.com`
  await step("Settings: email alerts, connections, and inviting a teammate", async () => {
    await page.goto(`${BASE}/dashboard/settings`)
    await page.getByRole("heading", { name: "Email alerts" }).waitFor()
    await page.getByRole("radio", { name: /Only when a visitor needs a person/ }).click()
    await page
      .getByRole("radio", { name: /Only when a visitor needs a person/, checked: true })
      .waitFor()
    await page.getByRole("radio", { name: /^Everything/ }).click()
    await page.getByRole("button", { name: "Send me a test email" }).click()
    await page.getByText(/Test email sent to/).waitFor({ timeout: 15_000 })
    await page.getByText(/Connected to/).waitFor({ timeout: 15_000 })
    await page.getByLabel("Invite by email").fill(mateEmail)
    await page.getByRole("button", { name: "Send invite" }).click()
    await page.getByText(/Emailed an invitation to/).waitFor({ timeout: 15_000 })
    await page.getByRole("list", { name: "Pending invitations" }).getByText(mateEmail).waitFor()
    await sleep(500)
    await shot(page, "20-settings-team")
    // The link from the invitation email.
    for (let i = 0; i < 20 && !inviteLink; i++) {
      const r = await fetch(
        `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${mateEmail}"`)}`,
      )
      const d = (await r.json()) as { messages: { ID: string }[] }
      if (d.messages[0]) {
        const m = await fetch(`${MAILPIT}/api/v1/message/${d.messages[0].ID}`).then(
          (x) => x.json() as Promise<{ Text: string }>,
        )
        inviteLink = /(https?:\/\/\S+\/invite\/[\w-]+)/.exec(m.Text)?.[1] ?? ""
      }
      if (!inviteLink) await sleep(1000)
    }
    if (!inviteLink) throw new Error("no invitation email")
  })

  await step("Invitation: a teammate opens the link, creates an account, and joins", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const p = await ctx.newPage()
    watch(p, "invitee")
    await p.goto(inviteLink)
    await p.getByRole("heading", { name: /^Join / }).waitFor()
    await shot(p, "21-invite-landing")
    await p.getByRole("link", { name: "Create an account" }).click()
    await p.getByLabel("Name").fill("Ivy Invitee")
    if ((await p.getByLabel("Email").inputValue()) !== mateEmail)
      throw new Error("email not prefilled")
    await p.getByLabel("Password", { exact: true }).fill("correct-horse-battery")
    await p.getByRole("button", { name: "Create account" }).click()
    await p.getByRole("heading", { name: "Check your email" }).waitFor()
    await p.keyboard.type(await otpFor(mateEmail))
    await p.waitForURL(/\/invite\//, { timeout: 20_000 })
    await p.getByRole("button", { name: "Join the workspace" }).click()
    await p.waitForURL(/\/dashboard/, { timeout: 20_000 })
    await p.goto(`${BASE}/dashboard/settings`)
    await p.getByRole("list", { name: "Team members" }).getByText(mateEmail).waitFor()
    // Members see the team but cannot invite.
    if (await p.getByLabel("Invite by email").count())
      throw new Error("a member can see the invite form")
    await shot(p, "22-member-settings")
    await ctx.close()
  })

  await browser.close()
  const relevant = consoleErrors.filter(
    (e) =>
      !/favicon|Failed to load resource: the server responded with a status of 40[134]/.test(e),
  )
  if (relevant.length) console.log(`\nConsole errors:\n${relevant.map((e) => `  ${e}`).join("\n")}`)
  console.log(`\nScreenshots: ${SHOTS}`)
  if (failures.length) {
    console.log(
      `\n${failures.length} step(s) failed:\n${failures.map((f) => `  - ${f}`).join("\n")}`,
    )
    process.exit(1)
  }
  console.log("\nAll UI steps passed")
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
