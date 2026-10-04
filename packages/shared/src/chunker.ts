// Custom splitter, not LangChain. Headings, then paragraphs, then sentences.
// About 800 tokens per chunk (characters / 3.5), about 100 tokens of overlap.
// Every chunk starts with its heading path.
import { CHUNKING } from "./config"

export type TextChunk = { index: number; headingPath: string; content: string; tokens: number }

export function estimateTokens(text: string) {
  return Math.ceil(text.length / CHUNKING.charsPerToken)
}

type Section = { path: string[]; body: string }

function splitSections(text: string, title?: string): Section[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n")
  const sections: Section[] = []
  const stack: { level: number; title: string }[] = []
  let current: string[] = []
  let inFence = false

  const flush = () => {
    const body = current.join("\n").trim()
    if (body) {
      const path = stack.map((s) => s.title)
      sections.push({ path: path.length ? path : title ? [title] : [], body })
    }
    current = []
  }

  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence
    const heading = !inFence ? /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line) : null
    if (heading) {
      flush()
      const level = heading[1]!.length
      while (stack.length && stack[stack.length - 1]!.level >= level) stack.pop()
      stack.push({ level, title: heading[2]!.trim() })
      continue
    }
    current.push(line)
  }
  flush()
  return sections
}

function splitSentences(paragraph: string): string[] {
  const parts = paragraph.match(/[^.!?。！？\n]+(?:[.!?。！？]+["'”’)\]]*|\n|$)\s*/g)
  return (parts ?? [paragraph]).map((s) => s.trim()).filter(Boolean)
}

function hardSplit(text: string, max: number): string[] {
  const out: string[] = []
  let rest = text
  while (rest.length > max) {
    let cut = rest.lastIndexOf(" ", max)
    if (cut < max * 0.5) cut = max
    out.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  if (rest) out.push(rest)
  return out
}

/** Break a section body into units no larger than max characters. */
function units(body: string, max: number): string[] {
  const out: string[] = []
  for (const para of body.split(/\n\s*\n/)) {
    const p = para.trim()
    if (!p) continue
    if (p.length <= max) {
      out.push(p)
      continue
    }
    for (const sentence of splitSentences(p)) {
      if (sentence.length <= max) out.push(sentence)
      else out.push(...hardSplit(sentence, max))
    }
  }
  return out
}

function tail(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text
  const slice = text.slice(text.length - maxChars)
  const sentenceStart = slice.search(/(?<=[.!?。！？]\s)\S/)
  if (sentenceStart > 0) return slice.slice(sentenceStart)
  const space = slice.indexOf(" ")
  return space > 0 ? slice.slice(space + 1) : slice
}

export function chunkText(text: string, opts: { title?: string } = {}): TextChunk[] {
  const maxChars = Math.floor(CHUNKING.targetTokens * CHUNKING.charsPerToken)
  const overlapChars = Math.floor(CHUNKING.overlapTokens * CHUNKING.charsPerToken)
  const chunks: TextChunk[] = []

  for (const section of splitSections(text, opts.title)) {
    const headingPath = section.path.join(" > ")
    const prefix = headingPath ? `${headingPath}\n\n` : ""
    const budget = Math.max(400, maxChars - prefix.length)
    const pieces = units(section.body, budget - overlapChars)

    let buffer: string[] = []
    let length = 0
    let hasNew = false
    const emit = () => {
      if (!hasNew) return
      const body = buffer.join("\n\n")
      const content = prefix + body
      chunks.push({ index: chunks.length, headingPath, content, tokens: estimateTokens(content) })
      const overlap = tail(body, overlapChars)
      buffer = overlap ? [overlap] : []
      length = overlap.length
      hasNew = false
    }

    for (const piece of pieces) {
      if (length + piece.length + 2 > budget && hasNew) emit()
      buffer.push(piece)
      length += piece.length + 2
      hasNew = true
    }
    emit()
  }
  return chunks
}
