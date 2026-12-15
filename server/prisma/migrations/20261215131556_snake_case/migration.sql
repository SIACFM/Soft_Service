/*
  Warnings:

  - You are about to drop the column `observation` on the `audits` table. All the data in the column will be lost.
  - You are about to drop the column `service_score` on the `audits` table. All the data in the column will be lost.
  - You are about to drop the column `title` on the `audits` table. All the data in the column will be lost.
  - You are about to drop the column `government_Id` on the `district` table. All the data in the column will be lost.
  - Added the required column `audit_score` to the `audits` table without a default value. This is not possible if the table is not empty.
  - Added the required column `branch_id` to the `audits` table without a default value. This is not possible if the table is not empty.
  - Added the required column `government_id` to the `district` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "district" DROP CONSTRAINT "district_government_Id_fkey";

-- DropIndex
DROP INDEX "audits_audit_no_idx";

-- AlterTable
ALTER TABLE "audits" DROP COLUMN "observation",
DROP COLUMN "service_score",
DROP COLUMN "title",
ADD COLUMN     "audit_score" DECIMAL(5,2) NOT NULL,
ADD COLUMN     "branch_id" INTEGER NOT NULL;

-- AlterTable
ALTER TABLE "corrective_actions" ALTER COLUMN "created_at" SET DEFAULT now(),
ALTER COLUMN "due_at" SET DEFAULT (now() + interval '7 days');

-- AlterTable
ALTER TABLE "district" DROP COLUMN "government_Id",
ADD COLUMN     "government_id" INTEGER NOT NULL;

-- CreateIndex
CREATE INDEX "audits_audit_no_service_id_auditor_id_branch_id_idx" ON "audits"("audit_no", "service_id", "auditor_id", "branch_id");

-- AddForeignKey
ALTER TABLE "district" ADD CONSTRAINT "district_government_id_fkey" FOREIGN KEY ("government_id") REFERENCES "government"("id") ON DELETE CASCADE ON UPDATE CASCADE;
