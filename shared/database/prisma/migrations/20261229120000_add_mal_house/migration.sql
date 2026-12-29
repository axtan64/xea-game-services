-- AlterTable
ALTER TABLE "MalPlayerStats" ADD COLUMN "world" TEXT NOT NULL DEFAULT 'Space',
ADD COLUMN "house" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN "houseBest" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "MalPlayerStats_houseBest_idx" ON "MalPlayerStats"("houseBest");
