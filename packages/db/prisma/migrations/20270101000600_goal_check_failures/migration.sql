-- Additive: the previous release never reads or writes these columns.
ALTER TABLE "goals" ADD COLUMN "checkFailureFingerprint" TEXT;
ALTER TABLE "goals" ADD COLUMN "checkFailureRepeats" INTEGER NOT NULL DEFAULT 0;
