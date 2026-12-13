CREATE TABLE "EvidencePreparationControl" ("id" TEXT PRIMARY KEY DEFAULT 'preparation', "enabled" BOOLEAN NOT NULL DEFAULT false, "generation" INTEGER NOT NULL DEFAULT 0, "processedGeneration" INTEGER NOT NULL DEFAULT 0, "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "model" TEXT NOT NULL DEFAULT '', CHECK ("id"='preparation'));
CREATE TABLE "EvidencePreparationJob" ("id" TEXT PRIMARY KEY, "entrySourceId" TEXT NOT NULL UNIQUE, "sourceSetId" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'QUEUED', "owner" TEXT, "leaseUntil" TIMESTAMP(3), "cancelRequested" BOOLEAN NOT NULL DEFAULT false, "draft" JSONB, "feedback" TEXT, "packetRevisionId" TEXT, "model" TEXT NOT NULL, "policy" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL);
CREATE INDEX "EvidencePreparationJob_status_createdAt_idx" ON "EvidencePreparationJob"("status","createdAt");
CREATE TABLE "EvidencePreparationCall" ("id" TEXT PRIMARY KEY, "jobId" TEXT NOT NULL REFERENCES "EvidencePreparationJob"("id") ON DELETE CASCADE, "ordinal" INTEGER NOT NULL, "stage" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'RUNNING', "inputDigest" TEXT NOT NULL, "contentDigest" TEXT, "result" JSONB, "tokens" JSONB, "error" TEXT, "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "finishedAt" TIMESTAMP(3), UNIQUE("jobId","ordinal"));
-- Transactional change notification covers saves, undo, bulk import and cascades.
-- No inference runs in a write transaction; rapid saves are debounced by the consumer.
CREATE FUNCTION evidence_sources_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO "EvidencePreparationControl" ("id","generation","changedAt") VALUES ('preparation',1,CURRENT_TIMESTAMP)
 ON CONFLICT ("id") DO UPDATE SET "generation"="EvidencePreparationControl"."generation"+1,"changedAt"=CURRENT_TIMESTAMP;
 RETURN NULL;
END $$;
DO $$ DECLARE t TEXT; BEGIN
 FOREACH t IN ARRAY ARRAY['ProfileField','Skill','Experience','ExperienceSkill','Project','ProjectSkill','Education','Fact','KnowledgeDetail','ProjectEngineeringContext'] LOOP
 EXECUTE format('CREATE TRIGGER evidence_source_save AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH STATEMENT EXECUTE FUNCTION evidence_sources_changed()',t);
 END LOOP;
END $$;
