-- Customer Google Authenticator (TOTP) enrollment and single-use login challenges.
CREATE TABLE "customer_portal_authenticators" (
  "id" TEXT NOT NULL,
  "loginAccountId" TEXT NOT NULL,
  "secretEncrypted" TEXT NOT NULL,
  "verifiedAt" TIMESTAMP(3),
  "lastUsedStep" BIGINT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customer_portal_authenticators_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "customer_portal_authenticators_loginAccountId_key"
  ON "customer_portal_authenticators"("loginAccountId");

ALTER TABLE "customer_portal_authenticators"
  ADD CONSTRAINT "customer_portal_authenticators_loginAccountId_fkey"
  FOREIGN KEY ("loginAccountId") REFERENCES "customer_portal_accounts"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "customer_portal_authenticator_challenges" (
  "id" TEXT NOT NULL,
  "loginAccountId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "returnTo" TEXT NOT NULL DEFAULT '/account',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customer_portal_authenticator_challenges_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "customer_portal_authenticator_challenges_tokenHash_key"
  ON "customer_portal_authenticator_challenges"("tokenHash");
CREATE INDEX "customer_portal_authenticator_challenges_loginAccountId_expiresAt_idx"
  ON "customer_portal_authenticator_challenges"("loginAccountId", "expiresAt");

ALTER TABLE "customer_portal_authenticator_challenges"
  ADD CONSTRAINT "customer_portal_authenticator_challenges_loginAccountId_fkey"
  FOREIGN KEY ("loginAccountId") REFERENCES "customer_portal_accounts"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
