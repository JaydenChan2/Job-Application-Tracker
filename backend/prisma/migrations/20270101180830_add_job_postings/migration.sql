-- CreateTable
CREATE TABLE "job_posting" (
    "key" TEXT NOT NULL,
    "board_key" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "board_slug" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "location" TEXT,
    "remote" BOOLEAN NOT NULL,
    "url" TEXT NOT NULL,
    "posted_at" TIMESTAMPTZ(3) NOT NULL,
    "description" TEXT NOT NULL,
    "salary" TEXT,
    "employment_type" TEXT,
    "type_labels" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "version" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "job_posting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "board_scan" (
    "board_key" TEXT NOT NULL,
    "fetched_at" TIMESTAMPTZ(3),
    "failed_at" TIMESTAMPTZ(3),
    "error" TEXT,
    "posting_count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "board_scan_pkey" PRIMARY KEY ("board_key")
);

-- CreateIndex
CREATE INDEX "job_posting_board_key_idx" ON "job_posting"("board_key");
