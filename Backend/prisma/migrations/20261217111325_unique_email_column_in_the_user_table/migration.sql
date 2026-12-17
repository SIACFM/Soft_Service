/*
  Warnings:

  - A unique constraint covering the columns `[email]` on the table `users` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "corrective_actions" ALTER COLUMN "created_at" SET DEFAULT now(),
ALTER COLUMN "due_at" SET DEFAULT (now() + interval '7 days');

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
