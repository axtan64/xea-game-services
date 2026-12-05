-- AlterTable
ALTER TABLE "MalPlayerStats" ADD COLUMN "bossesBeaten" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN "pickedSite" JSONB NOT NULL DEFAULT '{}';
