-- CreateEnum
CREATE TYPE "AnalyticsEventType" AS ENUM ('PAGE_VIEW', 'CTA_CLICK', 'FORM_SUBMIT', 'QUOTE_REQUEST', 'SERVICE_VIEW', 'PROJECT_VIEW', 'POST_VIEW');

-- CreateTable
CREATE TABLE "analytics_events" (
    "id" UUID NOT NULL,
    "type" "AnalyticsEventType" NOT NULL,
    "path" TEXT NOT NULL,
    "entity_type" TEXT,
    "entity_slug" TEXT,
    "label" TEXT,
    "source" TEXT,
    "medium" TEXT,
    "campaign" TEXT,
    "user_agent" TEXT,
    "ip" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analytics_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "analytics_events_type_created_at_idx" ON "analytics_events"("type", "created_at");

-- CreateIndex
CREATE INDEX "analytics_events_entity_type_entity_slug_idx" ON "analytics_events"("entity_type", "entity_slug");

-- CreateIndex
CREATE INDEX "analytics_events_path_created_at_idx" ON "analytics_events"("path", "created_at");

-- CreateIndex
CREATE INDEX "analytics_events_source_idx" ON "analytics_events"("source");

-- CreateIndex
CREATE INDEX "analytics_events_created_at_idx" ON "analytics_events"("created_at");
