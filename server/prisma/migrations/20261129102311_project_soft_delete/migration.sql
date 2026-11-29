-- AlterTable
ALTER TABLE "corrective_actions" ALTER COLUMN "created_at" SET DEFAULT now(),
ALTER COLUMN "due_at" SET DEFAULT (now() + interval '7 days');

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "deleted_at" TIMESTAMPTZ(6);
