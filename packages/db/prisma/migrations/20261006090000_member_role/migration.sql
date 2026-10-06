-- Teams: a second role. Added on its own, because a new enum value cannot be used in the
-- same transaction that adds it.
ALTER TYPE "MemberRole" ADD VALUE IF NOT EXISTS 'member';
