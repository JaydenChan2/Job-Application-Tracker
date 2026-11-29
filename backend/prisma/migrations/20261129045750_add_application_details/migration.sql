-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "followUpAt" TIMESTAMP(3),
ADD COLUMN     "jobDescription" TEXT,
ADD COLUMN     "location" TEXT,
ADD COLUMN     "salary" TEXT;

-- CreateIndex
CREATE INDEX "Application_userId_idx" ON "Application"("userId");
