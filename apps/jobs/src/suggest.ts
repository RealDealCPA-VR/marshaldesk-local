// Regenerates the four suggested questions for a workspace from its ready sources.
import { db } from "@marshaldesk/db"
import { chatJson } from "@marshaldesk/shared/ai"
import { aiConfig } from "@marshaldesk/shared/config"
import {
  knowledgeBlock,
  suggestedQuestionsPrompt,
  suggestedQuestionsSchema,
} from "@marshaldesk/shared/prompts"
import { publish } from "@marshaldesk/shared/publish"

const timers = new Map<string, NodeJS.Timeout>()

/** Debounced: several sources finishing together cause one regeneration. */
export function scheduleSuggestedQuestions(workspaceId: string, delayMs = 1500) {
  clearTimeout(timers.get(workspaceId))
  timers.set(
    workspaceId,
    setTimeout(() => {
      timers.delete(workspaceId)
      regenerateSuggestedQuestions(workspaceId).catch((err) =>
        console.error(`[suggest] ${workspaceId} failed: ${(err as Error).message}`),
      )
    }, delayMs),
  )
}

export async function regenerateSuggestedQuestions(workspaceId: string) {
  const workspace = await db.workspace.findUnique({ where: { id: workspaceId } })
  if (!workspace) return

  // Spread the sample across sources: the first chunks of each ready source.
  const chunks = await db.$queryRawUnsafe<{ content: string; sourceTitle: string }[]>(
    `SELECT c."content", s."title" AS "sourceTitle"
       FROM "chunk" c JOIN "source" s ON s."id" = c."sourceId" AND s."readyRevision" = c."revision"
      WHERE c."workspaceId" = $1 AND c."index" < 4
      ORDER BY c."index", s."createdAt" DESC
      LIMIT 10`,
    workspaceId,
  )

  let questions: string[] = []
  if (chunks.length > 0) {
    const result = await chatJson<{ questions: string[] }>({
      model: aiConfig().models.suggest,
      effort: aiConfig().effort.suggest,
      schemaName: "suggested_questions",
      schema: suggestedQuestionsSchema as unknown as Record<string, unknown>,
      maxTokens: 400,
      temperature: 0.4,
      messages: [
        { role: "system", content: suggestedQuestionsPrompt(workspace.name) },
        {
          role: "user",
          content: knowledgeBlock(chunks.map((c) => ({ ...c, content: c.content.slice(0, 1800) }))),
        },
      ],
    })
    questions = (result.questions ?? [])
      .map((q) => String(q).trim())
      .filter((q) => q.length > 3 && q.length <= 90)
      .slice(0, 4)
  }

  await db.workspace.update({ where: { id: workspaceId }, data: { suggestedQuestions: questions } })
  console.log(`[suggest] ${workspaceId}: ${questions.length} questions`)
  await publish("workspace", workspaceId, { type: "workspace.updated" })
}
