-- AlterTable
ALTER TABLE "TrollPlayerStats" ADD COLUMN "settings" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN "tools" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN "toolbar" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN "boxes" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN "daily" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN "socialTasks" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN "friendDay" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "trials" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN "restriction" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN "bestTime" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "winDay" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "TrollReport" (
    "id" TEXT NOT NULL,
    "reporterId" BIGINT NOT NULL,
    "targetId" BIGINT NOT NULL,
    "reason" TEXT NOT NULL,
    "detail" TEXT,
    "jobId" TEXT NOT NULL,
    "crowd" INTEGER NOT NULL,
    "friendIds" BIGINT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "countedAt" TIMESTAMP(3),

    CONSTRAINT "TrollReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrollDay" (
    "day" INTEGER NOT NULL,
    "robloxId" BIGINT NOT NULL,
    "wins" INTEGER NOT NULL DEFAULT 0,
    "timePlayed" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "TrollDay_pkey" PRIMARY KEY ("day","robloxId")
);

-- CreateIndex
CREATE INDEX "TrollPlayerStats_wins_idx" ON "TrollPlayerStats"("wins");

-- CreateIndex
CREATE INDEX "TrollPlayerStats_timePlayed_idx" ON "TrollPlayerStats"("timePlayed");

-- CreateIndex
CREATE INDEX "TrollDay_robloxId_idx" ON "TrollDay"("robloxId");

-- CreateIndex
CREATE INDEX "TrollReport_reporterId_createdAt_idx" ON "TrollReport"("reporterId", "createdAt");

-- CreateIndex
CREATE INDEX "TrollReport_targetId_createdAt_idx" ON "TrollReport"("targetId", "createdAt");

-- CreateIndex
CREATE INDEX "TrollReport_createdAt_idx" ON "TrollReport"("createdAt");
