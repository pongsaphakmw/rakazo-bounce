-- Additive: the previous release never reads or writes this column; its rows keep it null.
ALTER TABLE "user_model_role_choices" ADD COLUMN "protocol" TEXT;
ALTER TABLE "space_model_role_choices" ADD COLUMN "protocol" TEXT;
