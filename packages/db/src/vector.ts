// The two vector operations live here as raw SQL. Prisma has no typed pgvector
// support in 7.x, so this is the contained fallback the tech-stack file names.
import type { PrismaClient } from "./generated/client"

export type NewChunk = {
  index: number
  headingPath: string
  content: string
  tokens: number
  embedding: number[]
}

export type RetrievedChunk = {
  id: string
  sourceId: string
  sourceTitle: string
  headingPath: string
  content: string
  similarity: number
}

export function toVectorLiteral(embedding: number[]): string {
  return `[${embedding.map((n) => (Number.isFinite(n) ? n : 0)).join(",")}]`
}

type Tx = Pick<PrismaClient, "$executeRawUnsafe">

export async function insertChunks(
  tx: Tx,
  args: { workspaceId: string; sourceId: string; revision: number; chunks: NewChunk[] },
) {
  for (const chunk of args.chunks) {
    await tx.$executeRawUnsafe(
      `INSERT INTO "chunk" ("id","workspaceId","sourceId","revision","index","headingPath","content","tokens","embedding")
       VALUES (gen_random_uuid()::text, $1, $2, $3, $4, $5, $6, $7, $8::vector)`,
      args.workspaceId,
      args.sourceId,
      args.revision,
      chunk.index,
      chunk.headingPath,
      chunk.content,
      chunk.tokens,
      toVectorLiteral(chunk.embedding),
    )
  }
}

/**
 * Top-k chunks for one workspace. The workspace filter and the "only the ready
 * revision of each source" filter are applied before ranking.
 */
export async function searchChunks(
  client: Pick<PrismaClient, "$queryRawUnsafe">,
  args: { workspaceId: string; embedding: number[]; limit: number },
): Promise<RetrievedChunk[]> {
  const rows = await client.$queryRawUnsafe<
    {
      id: string
      sourceId: string
      sourceTitle: string
      headingPath: string
      content: string
      similarity: number
    }[]
  >(
    `SELECT c."id", c."sourceId", s."title" AS "sourceTitle", c."headingPath", c."content",
            (1 - (c."embedding" <=> $2::vector))::float8 AS "similarity"
       FROM "chunk" c
       JOIN "source" s ON s."id" = c."sourceId" AND s."readyRevision" = c."revision"
      WHERE c."workspaceId" = $1 AND s."workspaceId" = $1 AND c."embedding" IS NOT NULL
      ORDER BY c."embedding" <=> $2::vector
      LIMIT $3`,
    args.workspaceId,
    toVectorLiteral(args.embedding),
    args.limit,
  )
  return rows.map((r) => ({ ...r, similarity: Number(r.similarity) }))
}
