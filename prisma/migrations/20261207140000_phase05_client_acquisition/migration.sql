-- Phase 05: Client Inquiry & Quotation System
-- Recreates status enums with the unified pipeline values, remapping
-- legacy values, and adds reference numbers / new fields.

-- ── InquiryStatus ──────────────────────────────────────────────
ALTER TYPE "InquiryStatus" RENAME TO "InquiryStatus_old";
CREATE TYPE "InquiryStatus" AS ENUM (
  'NEW', 'REVIEWING', 'CONTACTED', 'PROPOSAL_SENT',
  'NEGOTIATION', 'CONVERTED', 'REJECTED', 'CLOSED'
);
ALTER TABLE "contact_inquiries" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "contact_inquiries"
  ALTER COLUMN "status" TYPE "InquiryStatus"
  USING (
    CASE "status"::text
      WHEN 'IN_PROGRESS' THEN 'REVIEWING'
      WHEN 'RESOLVED' THEN 'CONVERTED'
      WHEN 'SPAM' THEN 'REJECTED'
      ELSE "status"::text
    END::"InquiryStatus"
  );
ALTER TABLE "contact_inquiries" ALTER COLUMN "status" SET DEFAULT 'NEW';
DROP TYPE "InquiryStatus_old";

-- ── QuoteStatus ────────────────────────────────────────────────
ALTER TYPE "QuoteStatus" RENAME TO "QuoteStatus_old";
CREATE TYPE "QuoteStatus" AS ENUM (
  'NEW', 'REVIEWING', 'CONTACTED', 'PROPOSAL_SENT',
  'NEGOTIATION', 'CONVERTED', 'REJECTED', 'CLOSED'
);
ALTER TABLE "quote_requests" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "quote_requests"
  ALTER COLUMN "status" TYPE "QuoteStatus"
  USING (
    CASE "status"::text
      WHEN 'QUOTED' THEN 'PROPOSAL_SENT'
      WHEN 'ACCEPTED' THEN 'CONVERTED'
      WHEN 'DECLINED' THEN 'REJECTED'
      ELSE "status"::text
    END::"QuoteStatus"
  );
ALTER TABLE "quote_requests" ALTER COLUMN "status" SET DEFAULT 'NEW';
DROP TYPE "QuoteStatus_old";

-- ── contact_inquiries columns ──────────────────────────────────
ALTER TABLE "contact_inquiries"
  ADD COLUMN "company" TEXT,
  ADD COLUMN "reference_number" TEXT,
  ADD COLUMN "status_history" JSONB,
  ADD COLUMN "next_follow_up_at" TIMESTAMP(3);

UPDATE "contact_inquiries"
SET "reference_number" = 'INQ-' || upper(substr(replace(id::text, '-', ''), 1, 8))
WHERE "reference_number" IS NULL;

ALTER TABLE "contact_inquiries"
  ALTER COLUMN "reference_number" SET NOT NULL;

CREATE UNIQUE INDEX "contact_inquiries_reference_number_key"
  ON "contact_inquiries"("reference_number");

-- ── quote_requests columns ─────────────────────────────────────
ALTER TABLE "quote_requests"
  ADD COLUMN "project_title" TEXT,
  ADD COLUMN "reference_number" TEXT,
  ADD COLUMN "status_history" JSONB,
  ADD COLUMN "followUps" JSONB,
  ADD COLUMN "next_follow_up_at" TIMESTAMP(3),
  ADD COLUMN "attachment_path" TEXT,
  ADD COLUMN "attachment_name" TEXT,
  ADD COLUMN "attachment_mime" TEXT,
  ADD COLUMN "attachment_size" INTEGER;

UPDATE "quote_requests"
SET "reference_number" = 'QTE-' || upper(substr(replace(id::text, '-', ''), 1, 8)),
    "project_title" = 'Untitled project'
WHERE "reference_number" IS NULL;

ALTER TABLE "quote_requests"
  ALTER COLUMN "reference_number" SET NOT NULL,
  ALTER COLUMN "project_title" SET NOT NULL;

CREATE UNIQUE INDEX "quote_requests_reference_number_key"
  ON "quote_requests"("reference_number");
