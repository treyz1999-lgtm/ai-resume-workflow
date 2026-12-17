ALTER TABLE "TailoringSelection" ADD COLUMN "recovery" JSONB;
ALTER TABLE "EvidencePreparationJob" ADD COLUMN "appliedOrdinal" INTEGER NOT NULL DEFAULT 0;
UPDATE "EvidencePreparationJob" j SET "appliedOrdinal" = COALESCE(
  (SELECT MAX(c.ordinal) FROM "EvidencePreparationCall" c WHERE c."jobId" = j.id AND c.status = 'COMPLETED'), 0);
