-- Getting-started checklist can be hidden by the owner.
ALTER TABLE "workspace" ADD COLUMN "checklistDismissedAt" TIMESTAMP(3);
