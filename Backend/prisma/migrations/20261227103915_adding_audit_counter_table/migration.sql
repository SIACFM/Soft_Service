-- AlterTable
ALTER TABLE "corrective_actions" ALTER COLUMN "created_at" SET DEFAULT now(),
ALTER COLUMN "due_at" SET DEFAULT (now() + interval '7 days');

-- CreateTable
CREATE TABLE "audit_counter" (
    "id" SMALLINT NOT NULL DEFAULT 1,
    "last_number" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "audit_counter_pkey" PRIMARY KEY ("id")
);
