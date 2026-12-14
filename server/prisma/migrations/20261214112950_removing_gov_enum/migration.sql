/*
  Warnings:

  - You are about to drop the column `project_id` on the `audits` table. All the data in the column will be lost.
  - You are about to drop the `location` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `project_location` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `project_services` table. If the table is not empty, all the data it contains will be lost.
  - Changed the type of `name` on the `government` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.

*/
-- DropForeignKey
ALTER TABLE "audits" DROP CONSTRAINT "audits_project_id_fkey";

-- DropForeignKey
ALTER TABLE "audits" DROP CONSTRAINT "audits_project_id_service_id_fkey";

-- DropForeignKey
ALTER TABLE "location" DROP CONSTRAINT "location_district_Id_fkey";

-- DropForeignKey
ALTER TABLE "location" DROP CONSTRAINT "location_typeId_fkey";

-- DropForeignKey
ALTER TABLE "project_location" DROP CONSTRAINT "project_location_location_id_fkey";

-- DropForeignKey
ALTER TABLE "project_location" DROP CONSTRAINT "project_location_project_id_fkey";

-- DropForeignKey
ALTER TABLE "project_services" DROP CONSTRAINT "project_services_project_id_fkey";

-- DropForeignKey
ALTER TABLE "project_services" DROP CONSTRAINT "project_services_service_id_fkey";

-- DropIndex
DROP INDEX "audits_project_id_submitted_at_idx";

-- AlterTable
ALTER TABLE "audits" DROP COLUMN "project_id";

-- AlterTable
ALTER TABLE "corrective_actions" ALTER COLUMN "created_at" SET DEFAULT now(),
ALTER COLUMN "due_at" SET DEFAULT (now() + interval '7 days');

-- AlterTable
ALTER TABLE "government" DROP COLUMN "name",
ADD COLUMN     "name" TEXT NOT NULL;

-- DropTable
DROP TABLE "location";

-- DropTable
DROP TABLE "project_location";

-- DropTable
DROP TABLE "project_services";

-- DropEnum
DROP TYPE "government_name";

-- CreateTable
CREATE TABLE "branch" (
    "id" SERIAL NOT NULL,
    "site_name" TEXT NOT NULL,
    "government_id" INTEGER NOT NULL,
    "district_id" INTEGER NOT NULL,
    "address" TEXT NOT NULL,
    "project_id" INTEGER NOT NULL,

    CONSTRAINT "branch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "branch_services" (
    "branch_id" INTEGER NOT NULL,
    "service_id" INTEGER NOT NULL,

    CONSTRAINT "branch_services_pkey" PRIMARY KEY ("branch_id","service_id")
);

-- CreateIndex
CREATE INDEX "branch_id_site_name_idx" ON "branch"("id", "site_name");

-- CreateIndex
CREATE INDEX "government_name_idx" ON "government"("name");

-- AddForeignKey
ALTER TABLE "branch" ADD CONSTRAINT "branch_government_id_fkey" FOREIGN KEY ("government_id") REFERENCES "government"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch" ADD CONSTRAINT "branch_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "district"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch" ADD CONSTRAINT "branch_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_services" ADD CONSTRAINT "branch_services_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_services" ADD CONSTRAINT "branch_services_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;
