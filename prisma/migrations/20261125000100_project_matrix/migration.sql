CREATE TABLE "ProjectMatrixSnapshot" (
    "id" TEXT NOT NULL,
    "version" SERIAL NOT NULL,
    "kbSnapshotId" TEXT NOT NULL,
    "engineeringSnapshotId" TEXT NOT NULL,
    "inputDigest" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProjectMatrixSnapshot_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ProjectMatrixSnapshot_version_key" ON "ProjectMatrixSnapshot"("version");
ALTER TABLE "ProjectMatrixSnapshot" ADD CONSTRAINT "ProjectMatrixSnapshot_kbSnapshotId_fkey"
FOREIGN KEY ("kbSnapshotId") REFERENCES "KnowledgeSnapshot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectMatrixSnapshot" ADD CONSTRAINT "ProjectMatrixSnapshot_engineeringSnapshotId_fkey"
FOREIGN KEY ("engineeringSnapshotId") REFERENCES "ProjectEngineeringSnapshot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
