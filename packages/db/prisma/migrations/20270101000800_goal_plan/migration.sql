-- Additive: the previous release never reads or writes these columns.
ALTER TABLE "goals" ADD COLUMN "planDone" INTEGER;
ALTER TABLE "goals" ADD COLUMN "planTotal" INTEGER;
ALTER TABLE "goals" ADD COLUMN "planStep" TEXT;
