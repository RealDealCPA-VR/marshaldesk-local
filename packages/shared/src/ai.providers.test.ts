// Run: ANTHROPIC_BASE_URL=... ANTHROPIC_API_KEY=... tsx src/ai.providers.test.ts
// Exercises the provider router against real endpoints: the default OpenAI-compatible
// gateway and an Anthropic Messages API endpoint (Anthropic itself, or a compatible proxy).
import assert from "node:assert/strict"
import { chatJson, chatText, streamChat } from "./ai"
import { CANNOT_ANSWER_TOOL, classificationSchema } from "./prompts"

const ANTHROPIC_MODEL = process.env.TEST_ANTHROPIC_MODEL ?? "claude-haiku-4-5"
const GATEWAY_MODEL = process.env.TEST_GATEWAY_MODEL ?? "fleet-fast"

async function run(spec: string) {
  const json = await chatJson<{ category: string; language: string }>({
    model: spec,
    schemaName: "classification",
    schema: classificationSchema as unknown as Record<string, unknown>,
    effort: "low",
    messages: [
      {
        role: "system",
        content: "Classify the message. Return JSON with category, language and reply.",
      },
      { role: "user", content: "Wie setze ich mein Passwort zurück?" },
    ],
  })
  assert.equal(json.category, "support", JSON.stringify(json))
  assert.equal(json.language, "de")

  const text = await chatText({
    model: spec,
    messages: [{ role: "user", content: "Reply with the single word: pong" }],
  })
  assert.match(text.toLowerCase(), /pong/)

  let streamed = ""
  let toolCalled = false
  for await (const ev of streamChat({
    model: spec,
    tools: [CANNOT_ANSWER_TOOL],
    messages: [
      {
        role: "system",
        content:
          "Answer only from the context. If it does not cover the question, call cannot_answer.",
      },
      {
        role: "user",
        content: "Context: Our office is in Berlin.\n\nQuestion: What is your refund policy?",
      },
    ],
  })) {
    if (ev.type === "text") streamed += ev.delta
    if (ev.type === "tool_call" && ev.name === "cannot_answer") toolCalled = true
  }
  assert.ok(toolCalled, `expected cannot_answer, got text: ${streamed.slice(0, 120)}`)

  let answer = ""
  for await (const ev of streamChat({
    model: spec,
    tools: [CANNOT_ANSWER_TOOL],
    messages: [
      {
        role: "user",
        content: "Context: Our office is in Berlin.\n\nQuestion: Where is your office?",
      },
    ],
  })) {
    if (ev.type === "text") answer += ev.delta
  }
  assert.match(answer, /Berlin/)
  console.log(
    `ok  ${spec}: json ${JSON.stringify(json)} · text "${text.trim()}" · tool call · streamed "${answer.trim().slice(0, 50)}"`,
  )
}

await run(GATEWAY_MODEL)
if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_BASE_URL)
  await run(`anthropic:${ANTHROPIC_MODEL}`)
else console.log("skip anthropic: set ANTHROPIC_API_KEY (or ANTHROPIC_BASE_URL) to test it")
