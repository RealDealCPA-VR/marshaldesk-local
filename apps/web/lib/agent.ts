import "server-only"
import { randomUUID } from "node:crypto"
import { db, searchChunks, type RetrievedChunk } from "@marshaldesk/db"
import { chatJson, embedQuery, streamChat, type ChatMessage } from "@marshaldesk/shared/ai"
import { aiConfig, RETRIEVAL } from "@marshaldesk/shared/config"
import {
  CANNOT_ANSWER_SENTINEL,
  CANNOT_ANSWER_TOOL,
  answerSystemPrompt,
  classificationSchema,
  classifierSystemPrompt,
  knowledgeBlock,
  neutralize,
  visitorBlock,
  type Classification,
} from "@marshaldesk/shared/prompts"
import { publish } from "@marshaldesk/shared/publish"
import { emitConversation, emitMessage, handoff, isAgentActive } from "./conversations"

// What "knows its limits" means in code:
//  1. Classify before retrieve.          2. Off-topic never reaches the answer model.
//  3. Small talk does not retrieve.       4. Support retrieves, then answers only from chunks.
//  5. Low similarity or cannot_answer -> handoff with fixed UI copy.
//  6. Sources are data, not instructions. 7. History is structural, so a visitor cannot forge a team line.
//  8. Every turn writes an agent_turn row.

type TurnRecord = {
  classification: string
  language: string | null
  outcome: "answered" | "handoff" | "refused" | "small_talk" | "abandoned" | "error"
  handoffReason?: string
  topSimilarity?: number
  retrievalQuery?: string
  sources?: { chunkId: string; sourceTitle: string; similarity: number; used: boolean }[]
  agentMessageId?: string
  error?: string
}

function wordCount(s: string) {
  return s.trim().split(/\s+/).filter(Boolean).length
}

export async function runAgentTurn(conversationId: string, visitorMessageId: string) {
  const started = Date.now()
  const timings: Record<string, number> = {}
  const models = aiConfig().models
  const usedModels: Record<string, string> = {}

  const conversation = await db.conversation.findUnique({
    where: { id: conversationId },
    include: { workspace: true },
  })
  if (!conversation || conversation.state !== "ai") return
  const { workspace } = conversation

  const writeTurn = async (t: TurnRecord) => {
    timings.totalMs = Date.now() - started
    await db.agentTurn.create({
      data: {
        workspaceId: workspace.id,
        conversationId,
        visitorMessageId,
        agentMessageId: t.agentMessageId ?? null,
        classification: t.classification,
        language: t.language,
        outcome: t.outcome,
        handoffReason: t.handoffReason ?? null,
        topSimilarity: t.topSimilarity ?? null,
        retrievalQuery: t.retrievalQuery ?? null,
        sources: t.sources ?? [],
        models: usedModels,
        timings,
        error: t.error ?? null,
      },
    })
  }

  /** A turn is abandoned if the conversation left `ai`, or a newer visitor message arrived. */
  const stillCurrent = async () => {
    const [c, latest] = await Promise.all([
      db.conversation.findUnique({ where: { id: conversationId }, select: { state: true } }),
      db.message.findFirst({
        where: { conversationId, role: "visitor" },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      }),
    ])
    return c?.state === "ai" && latest?.id === visitorMessageId
  }

  const saveAgentMessage = async (body: string, streamId?: string) => {
    const message = await db.message.create({
      data: { workspaceId: workspace.id, conversationId, role: "agent", body },
    })
    const updated = await db.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: message.createdAt },
    })
    await emitMessage(workspace.id, message, workspace.agentName, streamId)
    await emitConversation(updated)
    return message
  }

  if (!(await isAgentActive(workspace))) {
    await handoff(conversationId, "agent_off")
    await writeTurn({
      classification: "skipped",
      language: null,
      outcome: "handoff",
      handoffReason: "agent_off",
    })
    return
  }

  await publish("conversation", conversationId, {
    type: "agent.thinking",
    conversationId,
    active: true,
  })
  let language: string | null = null
  let classification = "unknown"

  try {
    const history = await db.message.findMany({
      where: { conversationId, kind: "text", role: { in: ["visitor", "agent", "member"] } },
      orderBy: { createdAt: "desc" },
      take: RETRIEVAL.historyMessages,
    })
    history.reverse()
    const current = history.find((m) => m.id === visitorMessageId)
    if (!current) return
    const earlier = history.filter((m) => m.id !== current.id && m.createdAt <= current.createdAt)

    // ---- 1. Classify. Cheap and fast. Off-topic and small talk stop here. ----
    let t = Date.now()
    usedModels.classify = models.classify
    const recent = earlier.slice(-4)
    const cls = await chatJson<Classification>({
      model: models.classify,
      effort: aiConfig().effort.classify,
      schemaName: "classification",
      schema: classificationSchema as unknown as Record<string, unknown>,
      maxTokens: 200,
      messages: [
        {
          role: "system",
          content: classifierSystemPrompt({
            workspaceName: workspace.name,
            agentName: workspace.agentName,
          }),
        },
        ...(recent.length
          ? [
              {
                role: "user" as const,
                content: `Earlier conversation (context only):\n${recent
                  .map(
                    (m) =>
                      `${m.role === "visitor" ? "Visitor" : "Support"}: ${neutralize(m.body).slice(0, 400)}`,
                  )
                  .join("\n")}`,
              },
            ]
          : []),
        { role: "user", content: visitorBlock(current.body) },
      ],
    })
    timings.classifyMs = Date.now() - t
    classification = ["support", "small_talk", "off_topic", "human_request"].includes(cls.category)
      ? cls.category
      : "support"
    language = (cls.language || "en").slice(0, 8).toLowerCase()

    if (classification === "human_request") {
      if (await stillCurrent()) await handoff(conversationId, "visitor_requested")
      await writeTurn({
        classification,
        language,
        outcome: "handoff",
        handoffReason: "visitor_requested",
      })
      return
    }

    if (classification === "small_talk" || classification === "off_topic") {
      const reply =
        cls.reply?.trim() ||
        (classification === "small_talk"
          ? `Hi! How can I help you with ${workspace.name} today?`
          : `I can only help with questions about ${workspace.name}.`)
      if (!(await stillCurrent())) {
        await writeTurn({ classification, language, outcome: "abandoned" })
        return
      }
      const message = await saveAgentMessage(reply.slice(0, 600))
      await writeTurn({
        classification,
        language,
        outcome: classification === "small_talk" ? "small_talk" : "refused",
        agentMessageId: message.id,
      })
      return
    }

    // ---- 2. Retrieve. Filter by workspace before ranking. ----
    t = Date.now()
    const previousQuestion = [...earlier].reverse().find((m) => m.role === "visitor")?.body
    const candidates = [current.body]
    if (previousQuestion && wordCount(current.body) <= RETRIEVAL.followUpMaxWords) {
      candidates.push(`${previousQuestion}\n${current.body}`)
    }
    let best: { query: string; chunks: RetrievedChunk[] } | null = null
    usedModels.embedding = aiConfig().embedding.model
    for (const query of candidates) {
      const vector = await embedQuery(query)
      const chunks = await searchChunks(db, {
        workspaceId: workspace.id,
        embedding: vector,
        limit: RETRIEVAL.topK,
      })
      if (!best || (chunks[0]?.similarity ?? 0) > (best.chunks[0]?.similarity ?? 0))
        best = { query, chunks }
    }
    timings.retrieveMs = Date.now() - t
    const top = best?.chunks[0]?.similarity ?? 0
    const context = (best?.chunks ?? []).filter(
      (c, i) =>
        (i === 0 && c.similarity >= RETRIEVAL.minBestSimilarity) ||
        (i > 0 && c.similarity >= RETRIEVAL.minContextSimilarity),
    )
    const sourceLog = (best?.chunks ?? []).map((c) => ({
      chunkId: c.id,
      sourceTitle: c.sourceTitle,
      similarity: Math.round(c.similarity * 1000) / 1000,
      used: context.includes(c),
    }))

    if (top < RETRIEVAL.minBestSimilarity || context.length === 0) {
      if (await stillCurrent()) await handoff(conversationId, "no_relevant_knowledge")
      await writeTurn({
        classification,
        language,
        outcome: "handoff",
        handoffReason: "no_relevant_knowledge",
        topSimilarity: top,
        retrievalQuery: best?.query,
        sources: sourceLog,
      })
      return
    }

    // ---- 3. Answer, streamed, only from the chunks. ----
    t = Date.now()
    usedModels.answer = models.answer
    const historyTurns: ChatMessage[] = earlier.map((m) =>
      m.role === "visitor"
        ? { role: "user", content: visitorBlock(m.body) }
        : { role: "assistant", content: neutralize(m.body) },
    )
    const messages: ChatMessage[] = [
      {
        role: "system",
        content: answerSystemPrompt({
          workspaceName: workspace.name,
          agentName: workspace.agentName,
          language,
        }),
      },
      ...historyTurns,
      {
        role: "user",
        content: `${knowledgeBlock(context.map((c) => ({ sourceTitle: c.sourceTitle, content: c.content })))}\n\n${visitorBlock(current.body)}\n\nAnswer in language "${language}" using only the knowledge base, or call cannot_answer.`,
      },
    ]

    const streamId = randomUUID()
    let text = ""
    let published = false
    let cannotAnswer: string | null = null
    let lastCheck = Date.now()
    let abandoned = false
    const controller = new AbortController()

    for await (const ev of streamChat({
      model: models.answer,
      messages,
      tools: [CANNOT_ANSWER_TOOL],
      effort: aiConfig().effort.answer,
      signal: controller.signal,
    })) {
      if (ev.type === "tool_call") {
        if (ev.name === "cannot_answer") cannotAnswer = ev.arguments || "cannot_answer"
        continue
      }
      // A safety refusal is handled like "cannot answer": a person takes over.
      if (ev.type === "refusal") {
        cannotAnswer = "refusal"
        continue
      }
      // A fallback model took over mid-stream: its answer replaces the partial one.
      if (ev.type === "reset") {
        text = ""
        continue
      }
      if (ev.type !== "text") continue
      if (!timings.firstTokenMs) timings.firstTokenMs = Date.now() - t
      text += ev.delta
      const lead = text.trimStart()
      if (lead.includes(CANNOT_ANSWER_SENTINEL)) {
        cannotAnswer = "sentinel"
        controller.abort()
        break
      }
      // Could still turn into the sentinel: keep holding.
      if (CANNOT_ANSWER_SENTINEL.startsWith(lead)) continue
      // Hold the first 40 characters, so a tool call after a short lead-in is never shown.
      if (!published && text.length < RETRIEVAL.streamHoldChars) continue
      if (Date.now() - lastCheck > 1500) {
        lastCheck = Date.now()
        if (!(await stillCurrent())) {
          abandoned = true
          controller.abort()
          break
        }
      }
      published = true
      await publish("conversation", conversationId, {
        type: "message.delta",
        conversationId,
        streamId,
        text,
      })
    }
    timings.answerMs = Date.now() - t

    if (abandoned || !(await stillCurrent())) {
      if (published)
        await publish("conversation", conversationId, {
          type: "message.stream_aborted",
          conversationId,
          streamId,
        })
      await writeTurn({
        classification,
        language,
        outcome: "abandoned",
        topSimilarity: top,
        retrievalQuery: best?.query,
        sources: sourceLog,
      })
      return
    }

    const answer = text.replace(CANNOT_ANSWER_SENTINEL, "").trim()
    if (cannotAnswer || !answer) {
      if (published)
        await publish("conversation", conversationId, {
          type: "message.stream_aborted",
          conversationId,
          streamId,
        })
      await handoff(conversationId, "cannot_answer")
      await writeTurn({
        classification,
        language,
        outcome: "handoff",
        handoffReason: "cannot_answer",
        topSimilarity: top,
        retrievalQuery: best?.query,
        sources: sourceLog,
      })
      return
    }

    const message = await saveAgentMessage(answer, streamId)
    await writeTurn({
      classification,
      language,
      outcome: "answered",
      topSimilarity: top,
      retrievalQuery: best?.query,
      sources: sourceLog,
      agentMessageId: message.id,
    })
  } catch (err) {
    const error = (err as Error).message.slice(0, 500)
    console.error(`[agent] ${conversationId} failed:`, error)
    // Do not guess on failure: hand off to a person.
    if (await stillCurrent().catch(() => false)) await handoff(conversationId, "agent_error")
    await writeTurn({
      classification,
      language,
      outcome: "error",
      handoffReason: "agent_error",
      error,
    }).catch(() => {})
  } finally {
    await publish("conversation", conversationId, {
      type: "agent.thinking",
      conversationId,
      active: false,
    })
  }
}
