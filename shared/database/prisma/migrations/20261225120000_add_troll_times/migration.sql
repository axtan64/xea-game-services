-- AlterTable
ALTER TABLE "TrollPlayerStats" ADD COLUMN "dayRun" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "TrollDay" ADD COLUMN "bestRun" INTEGER;
