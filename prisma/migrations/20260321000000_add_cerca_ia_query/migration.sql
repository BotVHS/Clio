-- CreateTable
CREATE TABLE "CercaIAQuery" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "hits" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CercaIAQuery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CercaIAQuery_userId_idx" ON "CercaIAQuery"("userId");

-- AddForeignKey
ALTER TABLE "CercaIAQuery" ADD CONSTRAINT "CercaIAQuery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
