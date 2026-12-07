-- CreateTable
CREATE TABLE "DashboardUser" (
    "robloxId" BIGINT NOT NULL,
    "rank" TEXT,
    "games" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "areas" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "addedBy" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DashboardUser_pkey" PRIMARY KEY ("robloxId")
);

-- CreateTable
CREATE TABLE "DashboardAccount" (
    "robloxId" BIGINT NOT NULL,
    "session" TEXT NOT NULL,
    "linkedBy" BIGINT NOT NULL,
    "refusedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DashboardAccount_pkey" PRIMARY KEY ("robloxId")
);
