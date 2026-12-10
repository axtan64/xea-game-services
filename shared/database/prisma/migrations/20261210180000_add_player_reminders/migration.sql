-- CreateTable
CREATE TABLE "PlayerReminder" (
    "gameId" TEXT NOT NULL,
    "userId" BIGINT NOT NULL,
    "messageId" TEXT NOT NULL,
    "parameters" JSONB,
    "category" TEXT,
    "sendAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlayerReminder_pkey" PRIMARY KEY ("gameId","userId")
);

-- CreateIndex
CREATE INDEX "PlayerReminder_sendAt_idx" ON "PlayerReminder"("sendAt");

-- AddForeignKey
ALTER TABLE "PlayerReminder" ADD CONSTRAINT "PlayerReminder_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;
