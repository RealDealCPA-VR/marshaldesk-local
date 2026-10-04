// Run with: pnpm --filter @marshaldesk/shared test:chunker
import assert from "node:assert/strict"
import { chunkText } from "./chunker"

const para = (n: number) =>
  Array.from(
    { length: n },
    (_, i) => `Sentence number ${i} explains a detail of the refund policy in plain words.`,
  ).join(" ")

const doc = `# Billing\n\nIntro paragraph.\n\n## Refunds\n\n${para(40)}\n\n${para(40)}\n\n## Invoices\n\nShort section.\n\n\`\`\`\n# not a heading\n\`\`\`\n`
const chunks = chunkText(doc)

assert.ok(chunks.length >= 3, `expected several chunks, got ${chunks.length}`)
for (const c of chunks) {
  assert.ok(c.tokens <= 900, `chunk ${c.index} too large: ${c.tokens}`)
  if (c.headingPath)
    assert.ok(c.content.startsWith(c.headingPath), "chunk must start with its heading path")
}
assert.equal(chunks[0]!.headingPath, "Billing")
assert.ok(chunks.some((c) => c.headingPath === "Billing > Refunds"))
assert.ok(
  chunks.some(
    (c) => c.headingPath === "Billing > Invoices" && c.content.includes("# not a heading"),
  ),
)

const refunds = chunks.filter((c) => c.headingPath === "Billing > Refunds")
assert.ok(refunds.length >= 2, "long section must split")
const firstEnd = refunds[0]!.content.slice(-60)
assert.ok(
  refunds[1]!.content.includes(firstEnd.trim().slice(-30)),
  "consecutive chunks must overlap",
)

const plain = chunkText("Just one line of text.", { title: "notes.txt" })
assert.equal(plain.length, 1)
assert.equal(plain[0]!.headingPath, "notes.txt")

console.log(
  `chunker ok: ${chunks.length} chunks`,
  chunks.map((c) => `${c.headingPath}:${c.tokens}`).join(", "),
)
