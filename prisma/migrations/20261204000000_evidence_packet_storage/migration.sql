CREATE TABLE "EvidenceEntrySource" (
 "id" TEXT PRIMARY KEY, "entryId" TEXT NOT NULL, "kind" TEXT NOT NULL CHECK ("kind" IN ('project','experience')),
 "digest" TEXT NOT NULL, "sourceDigest" TEXT NOT NULL, "descriptor" JSONB NOT NULL, "originals" JSONB NOT NULL,
 "kbSnapshotId" TEXT NOT NULL REFERENCES "KnowledgeSnapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "engineeringSnapshotId" TEXT NOT NULL REFERENCES "ProjectEngineeringSnapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "EvidenceEntrySource_kind_entryId_digest_key" ON "EvidenceEntrySource"("kind","entryId","digest");
CREATE TABLE "EvidenceSourceSet" (
 "id" TEXT PRIMARY KEY, "version" SERIAL NOT NULL, "digest" TEXT NOT NULL,
 "kbSnapshotId" TEXT NOT NULL REFERENCES "KnowledgeSnapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "engineeringSnapshotId" TEXT NOT NULL REFERENCES "ProjectEngineeringSnapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "entries" JSONB NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "EvidenceSourceSet_version_key" ON "EvidenceSourceSet"("version");
CREATE UNIQUE INDEX "EvidenceSourceSet_digest_key" ON "EvidenceSourceSet"("digest");
CREATE TABLE "EvidencePacketRevision" (
 "id" TEXT PRIMARY KEY, "packetId" TEXT NOT NULL, "revision" INTEGER NOT NULL CHECK ("revision">0),
 "entrySourceId" TEXT NOT NULL REFERENCES "EvidenceEntrySource"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "policy" TEXT NOT NULL, "digest" TEXT NOT NULL, "payload" JSONB NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "EvidencePacketRevision_packetId_revision_key" ON "EvidencePacketRevision"("packetId","revision");
CREATE UNIQUE INDEX "EvidencePacketRevision_digest_key" ON "EvidencePacketRevision"("digest");
CREATE TABLE "EvidenceBundle" (
 "id" TEXT PRIMARY KEY, "sourceSetId" TEXT NOT NULL REFERENCES "EvidenceSourceSet"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "digest" TEXT NOT NULL, "manifest" JSONB NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "EvidenceBundle_digest_key" ON "EvidenceBundle"("digest");
CREATE TABLE "EvidenceBundleItem" (
 "bundleId" TEXT NOT NULL REFERENCES "EvidenceBundle"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "entryId" TEXT NOT NULL, "packetRevisionId" TEXT NOT NULL REFERENCES "EvidencePacketRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 PRIMARY KEY ("bundleId","entryId")
);
CREATE UNIQUE INDEX "EvidenceBundleItem_bundleId_packetRevisionId_key" ON "EvidenceBundleItem"("bundleId","packetRevisionId");
CREATE TABLE "EvidencePublication" (
 "id" TEXT PRIMARY KEY DEFAULT 'packets' CHECK ("id"='packets'),
 "desiredSourceSetId" TEXT NOT NULL REFERENCES "EvidenceSourceSet"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "bundleId" TEXT REFERENCES "EvidenceBundle"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE FUNCTION evidence_history_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Evidence history is immutable; create a new revision'; END;
$$;
CREATE TRIGGER evidence_entry_immutable BEFORE UPDATE ON "EvidenceEntrySource" FOR EACH ROW EXECUTE FUNCTION evidence_history_immutable();
CREATE TRIGGER evidence_sources_immutable BEFORE UPDATE ON "EvidenceSourceSet" FOR EACH ROW EXECUTE FUNCTION evidence_history_immutable();
CREATE TRIGGER evidence_packet_immutable BEFORE UPDATE ON "EvidencePacketRevision" FOR EACH ROW EXECUTE FUNCTION evidence_history_immutable();
CREATE TRIGGER evidence_bundle_immutable BEFORE UPDATE ON "EvidenceBundle" FOR EACH ROW EXECUTE FUNCTION evidence_history_immutable();
CREATE TRIGGER evidence_item_immutable BEFORE UPDATE ON "EvidenceBundleItem" FOR EACH ROW EXECUTE FUNCTION evidence_history_immutable();
