-- Additive: the previous release never reads or writes this table.
CREATE TABLE "goals" (
  "id" TEXT PRIMARY KEY,
  "spaceId" TEXT NOT NULL REFERENCES "spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "botId" TEXT NOT NULL REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "threadId" TEXT NOT NULL REFERENCES "threads"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" TEXT NOT NULL,
  "sourceMessageId" TEXT REFERENCES "messages"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "condition" TEXT NOT NULL,
  "verifyCommand" TEXT,
  "setBy" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'active',
  "pauseReason" TEXT,
  "turns" INTEGER NOT NULL DEFAULT 0,
  "maxTurns" INTEGER NOT NULL DEFAULT 50,
  "idleTurns" INTEGER NOT NULL DEFAULT 0,
  "lastReason" TEXT,
  "evaluatedRunId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "goals_threadId_key" ON "goals"("threadId");
CREATE INDEX "goals_spaceId_userId_idx" ON "goals"("spaceId", "userId");
CREATE INDEX "goals_sourceMessageId_idx" ON "goals"("sourceMessageId");

ALTER TABLE "goals" ENABLE ROW LEVEL SECURITY;
CREATE POLICY goals_system ON "goals" USING ((SELECT app_rls_bypass()));
CREATE POLICY goals_tenant ON "goals"
  USING ("spaceId" = NULLIF(current_setting('app.space_id', true), ''));
