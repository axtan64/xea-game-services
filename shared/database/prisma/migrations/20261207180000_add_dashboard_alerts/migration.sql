-- CreateTable
CREATE TABLE "DashboardAlert" (
    "robloxId" BIGINT NOT NULL,
    "robuxAt" INTEGER,
    "pendingAt" INTEGER,
    "lastNotice" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DashboardAlert_pkey" PRIMARY KEY ("robloxId")
);

-- CreateTable
CREATE TABLE "DashboardPushSubscription" (
    "endpoint" TEXT NOT NULL,
    "robloxId" BIGINT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DashboardPushSubscription_pkey" PRIMARY KEY ("endpoint")
);

-- CreateIndex
CREATE INDEX "DashboardPushSubscription_robloxId_idx" ON "DashboardPushSubscription"("robloxId");

