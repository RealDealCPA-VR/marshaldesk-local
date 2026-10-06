-- Email alerts about visitors: a per-member preference, and a per-conversation throttle.
CREATE TYPE "EmailNotifications" AS ENUM ('all', 'handoffs', 'off');
ALTER TABLE "member" ADD COLUMN "emailNotifications" "EmailNotifications" NOT NULL DEFAULT 'all';
ALTER TABLE "conversation" ADD COLUMN "lastEmailedAt" TIMESTAMP(3);

-- Team invitations. Only a SHA-256 hash of the invite token is stored.
CREATE TABLE "invitation" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "MemberRole" NOT NULL DEFAULT 'member',
    "tokenHash" TEXT NOT NULL,
    "invitedById" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "invitation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "invitation_tokenHash_key" ON "invitation"("tokenHash");
CREATE INDEX "invitation_workspaceId_idx" ON "invitation"("workspaceId");
CREATE INDEX "invitation_email_idx" ON "invitation"("email");
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;
