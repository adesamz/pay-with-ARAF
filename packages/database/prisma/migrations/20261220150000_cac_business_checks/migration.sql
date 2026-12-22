-- CAC business checks (additive only: new columns with defaults and one new table).

-- Partners and vendors: CAC entity type and check status.
ALTER TABLE "partners" ADD COLUMN "entityType" TEXT;
ALTER TABLE "partners" ADD COLUMN "cacStatus" TEXT NOT NULL DEFAULT 'NOT_CHECKED';
ALTER TABLE "vendors" ADD COLUMN "entityType" TEXT;
ALTER TABLE "vendors" ADD COLUMN "cacStatus" TEXT NOT NULL DEFAULT 'NOT_CHECKED';

-- Settlement accounts: bank account name vs CAC name (evidence only).
ALTER TABLE "vendor_settlement_accounts" ADD COLUMN "cacNameMatch" TEXT NOT NULL DEFAULT 'NOT_CHECKED';
ALTER TABLE "vendor_settlement_accounts" ADD COLUMN "cacName" TEXT;

-- One row per CAC check.
CREATE TABLE "business_verifications" (
    "id" TEXT NOT NULL,
    "environment" "Environment" NOT NULL,
    "kind" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "numberAsTyped" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "businessStatus" TEXT,
    "result" JSONB,
    "nameChecked" TEXT,
    "provider" TEXT NOT NULL,
    "partnerId" TEXT,
    "vendorId" TEXT,
    "settlementAccountId" TEXT,
    "confirmed" BOOLEAN,
    "fieldsChanged" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "actorId" TEXT,
    "actorName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "business_verifications_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "business_verifications_environment_kind_number_createdAt_idx" ON "business_verifications"("environment", "kind", "number", "createdAt");
CREATE INDEX "business_verifications_partnerId_idx" ON "business_verifications"("partnerId");
CREATE INDEX "business_verifications_vendorId_idx" ON "business_verifications"("vendorId");

ALTER TABLE "business_verifications" ADD CONSTRAINT "business_verifications_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "partners"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "business_verifications" ADD CONSTRAINT "business_verifications_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;
