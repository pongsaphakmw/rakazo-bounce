CREATE TABLE "user_search_credentials" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "secretId" TEXT NOT NULL,
  "baseUrl" TEXT,
  "engine" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "user_search_credentials_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "user_search_credentials_userId_fkey" FOREIGN KEY ("userId")
    REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "user_search_credentials_userId_provider_key"
  ON "user_search_credentials"("userId", "provider");
CREATE INDEX "user_search_credentials_userId_provider_updatedAt_idx"
  ON "user_search_credentials"("userId", "provider", "updatedAt");

CREATE TABLE "user_search_provider_choices" (
  "userId" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "provider" TEXT NOT NULL,
  CONSTRAINT "user_search_provider_choices_pkey" PRIMARY KEY ("userId", "position"),
  CONSTRAINT "user_search_provider_choices_userId_fkey" FOREIGN KEY ("userId")
    REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "user_search_provider_choices_userId_provider_key"
  ON "user_search_provider_choices"("userId", "provider");

ALTER TABLE "user_search_credentials" ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_search_credentials_tenant ON "user_search_credentials"
  USING ("userId" = NULLIF(current_setting('app.user_id', true), ''));
CREATE POLICY user_search_credentials_system ON "user_search_credentials"
  USING ((SELECT app_rls_bypass()));

ALTER TABLE "user_search_provider_choices" ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_search_provider_choices_tenant ON "user_search_provider_choices"
  USING ("userId" = NULLIF(current_setting('app.user_id', true), ''));
CREATE POLICY user_search_provider_choices_system ON "user_search_provider_choices"
  USING ((SELECT app_rls_bypass()));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rakazo_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE
      ON "user_search_credentials", "user_search_provider_choices"
      TO rakazo_app;
  END IF;
END $$;
