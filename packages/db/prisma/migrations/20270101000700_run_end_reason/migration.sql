-- Additive: the previous release never reads or writes this column; its runs keep it null.
ALTER TABLE "runs" ADD COLUMN "endReason" TEXT;
