-- M1 is unreleased. Pre-version experimental rows use a different digest
-- policy and cannot safely be relabeled as v1. Refuse rather than rewrite them.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "EvidenceEntrySource") OR EXISTS (SELECT 1 FROM "EvidenceSourceSet") THEN
    RAISE EXCEPTION 'Unversioned experimental evidence sources exist; preserve/export them and explicitly migrate their digest policy before proceeding';
  END IF;
END $$;

ALTER TABLE "EvidenceEntrySource" ADD COLUMN "adapterVersion" TEXT NOT NULL DEFAULT 'evidence-sources@1';
ALTER TABLE "EvidenceSourceSet" ADD COLUMN "adapterVersion" TEXT NOT NULL DEFAULT 'evidence-sources@1';
