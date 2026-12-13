CREATE TABLE "ProjectEngineeringContext" (
    "projectId" TEXT NOT NULL,
    "problemsAndConstraints" TEXT NOT NULL DEFAULT '',
    "decisionsAndReasoning" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProjectEngineeringContext_pkey" PRIMARY KEY ("projectId")
);

CREATE TABLE "ProjectEngineeringSnapshot" (
    "id" TEXT NOT NULL,
    "version" SERIAL NOT NULL,
    "digest" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProjectEngineeringSnapshot_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ProjectEngineeringSnapshot_version_key" ON "ProjectEngineeringSnapshot"("version");

ALTER TABLE "ProjectEngineeringContext" ADD CONSTRAINT "ProjectEngineeringContext_projectId_fkey"
FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
