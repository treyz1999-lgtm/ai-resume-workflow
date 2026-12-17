ALTER TABLE "DiscoveryPosting"
  ADD COLUMN "capturedCompany" TEXT,
  ADD COLUMN "capturedRole" TEXT,
  ADD COLUMN "analysisState" TEXT NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "autoDecision" JSONB;
ALTER TABLE "TailoringSelection"
  ADD COLUMN "selectedPosting" JSONB,
  ADD COLUMN "admissionReason" TEXT,
  ADD COLUMN "startAfter" TIMESTAMP(3);

-- Prefer the original intake over inferred labels when restoring a failed analysis.
WITH originals AS (
  SELECT DISTINCT ON (item->>'id') item->>'id' AS id, item->'posting' AS posting
  FROM "DiscoveryScan" s CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(s.checkpoint->'items')='array' THEN s.checkpoint->'items' ELSE '[]'::jsonb END
  ) AS item
  WHERE item ? 'id' ORDER BY item->>'id', s."createdAt"
)
UPDATE "DiscoveryPosting" p SET "capturedCompany"=o.posting->>'company', "capturedRole"=o.posting->>'role'
FROM originals o WHERE p.id=o.id;
UPDATE "DiscoveryPosting" SET
  "capturedCompany"=COALESCE("capturedCompany",company),
  "capturedRole"=COALESCE("capturedRole",role),
  "analysisState"=CASE WHEN "analysisError" IS NOT NULL THEN 'FALLBACK'
                       WHEN coverage IS NOT NULL THEN 'ANALYZED' ELSE 'PENDING' END,
  "autoDecision"=CASE WHEN complete THEN '{"outcome":"historical"}'::jsonb END;
UPDATE "DiscoveryPosting" SET coverage=NULL, extracted=NULL,
  company="capturedCompany",role="capturedRole" WHERE "analysisState"='FALLBACK';
UPDATE "TailoringSelection" t SET "selectedPosting"=jsonb_build_object(
  'company',p.company,'role',p.role,'jd',p.jd,'url',p.url,'source',p.source,'extracted',p.extracted)
FROM "DiscoveryPosting" p WHERE p.id=t."postingId";
