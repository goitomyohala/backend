-- AlterTable
ALTER TABLE "announcements" ADD COLUMN IF NOT EXISTS "image_url" TEXT,
ADD COLUMN IF NOT EXISTS "location" TEXT,
ADD COLUMN IF NOT EXISTS "priority" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "company_profile" ADD COLUMN IF NOT EXISTS "mission" TEXT,
ADD COLUMN IF NOT EXISTS "vision" TEXT;

-- AlterTable
ALTER TABLE "contact_inquiries" ADD COLUMN IF NOT EXISTS "converted_at" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "followUps" JSONB;

-- AlterTable
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "case_study" TEXT,
ADD COLUMN IF NOT EXISTS "category" TEXT;

-- AlterTable
ALTER TABLE "services" ADD COLUMN IF NOT EXISTS "image_url" TEXT,
ADD COLUMN IF NOT EXISTS "technologies" TEXT[];
