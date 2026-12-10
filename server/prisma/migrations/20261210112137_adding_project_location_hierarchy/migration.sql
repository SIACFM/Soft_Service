/*
  Warnings:

  - You are about to drop the column `location` on the `projects` table. All the data in the column will be lost.
  - You are about to drop the column `type` on the `projects` table. All the data in the column will be lost.
  - Made the column `audit_id` on table `corrective_actions` required. This step will fail if there are existing NULL values in that column.
  - Added the required column `type_id` to the `projects` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "government_name" AS ENUM ('Alexandria', 'Assiut', 'Aswan', 'Behera', 'BeniSuef', 'Cairo', 'Dakahlia', 'Damietta', 'Fayoum', 'Gharbia', 'Giza', 'Ismailia', 'KafrElShikh', 'Kalyoubia', 'Luxor', 'Matrouh', 'Menia', 'Menoufia', 'NewValley', 'NorthSinai', 'PortSaid', 'Qena', 'RedSea', 'Sharkia', 'SouthSinai', 'Suhag', 'Suez');

-- CreateEnum
CREATE TYPE "type_name" AS ENUM ('Agriculture', 'Automotive', 'Bank', 'BeautyAndWellness', 'Construction', 'Consulting', 'CorporateOffice', 'Education', 'Energy', 'Entertainment', 'FinancialServices', 'FoodAndBeverage', 'Government', 'Healthcare', 'Hospitality', 'Hotel', 'Industrial', 'InformationTechnology', 'Insurance', 'Logistics', 'Manufacturing', 'Mall', 'Media', 'MixedUse', 'NonProfit', 'OfficeBuilding', 'Residential', 'RealEstate', 'ReligiousInstitution', 'Retail', 'School', 'ShoppingCenter', 'SportsAndFitness', 'Telecommunications', 'Transportation', 'TravelAndTourism', 'University', 'Warehouse', 'Other');

-- DropIndex
DROP INDEX "corrective_actions_project_id_status_idx";

-- DropIndex
DROP INDEX "project_users_user_id_idx";

-- AlterTable
ALTER TABLE "corrective_actions" ALTER COLUMN "audit_id" SET NOT NULL,
ALTER COLUMN "created_at" SET DEFAULT now(),
ALTER COLUMN "due_at" SET DEFAULT (now() + interval '7 days');

-- AlterTable
ALTER TABLE "projects" DROP COLUMN "location",
DROP COLUMN "type",
ADD COLUMN     "type_id" INTEGER NOT NULL;

-- CreateTable
CREATE TABLE "government" (
    "id" SERIAL NOT NULL,
    "name" "government_name" NOT NULL,

    CONSTRAINT "government_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "district" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "government_Id" INTEGER NOT NULL,

    CONSTRAINT "district_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "type" (
    "id" SERIAL NOT NULL,
    "name" "type_name" NOT NULL,

    CONSTRAINT "type_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "location" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "district_Id" INTEGER NOT NULL,
    "typeId" INTEGER NOT NULL,

    CONSTRAINT "location_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_location" (
    "project_id" INTEGER NOT NULL,
    "location_id" INTEGER NOT NULL,

    CONSTRAINT "project_location_pkey" PRIMARY KEY ("project_id","location_id")
);

-- CreateIndex
CREATE INDEX "government_name_idx" ON "government"("name");

-- CreateIndex
CREATE INDEX "district_id_name_idx" ON "district"("id", "name");

-- CreateIndex
CREATE INDEX "type_name_idx" ON "type"("name");

-- CreateIndex
CREATE INDEX "location_name_idx" ON "location"("name");

-- CreateIndex
CREATE INDEX "project_location_project_id_location_id_idx" ON "project_location"("project_id", "location_id");

-- CreateIndex
CREATE INDEX "audits_audit_no_idx" ON "audits"("audit_no");

-- CreateIndex
CREATE INDEX "corrective_actions_project_id_status_severity_title_assigne_idx" ON "corrective_actions"("project_id", "status", "severity", "title", "assigned_to", "due_at");

-- CreateIndex
CREATE INDEX "project_users_project_id_user_id_idx" ON "project_users"("project_id", "user_id");

-- CreateIndex
CREATE INDEX "projects_name_type_id_idx" ON "projects"("name", "type_id");

-- CreateIndex
CREATE INDEX "service_components_name_en_name_ar_idx" ON "service_components"("name_en", "name_ar");

-- CreateIndex
CREATE INDEX "services_name_en_name_ar_idx" ON "services"("name_en", "name_ar");

-- CreateIndex
CREATE INDEX "users_name_email_phone_idx" ON "users"("name", "email", "phone");

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_type_id_fkey" FOREIGN KEY ("type_id") REFERENCES "type"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "district" ADD CONSTRAINT "district_government_Id_fkey" FOREIGN KEY ("government_Id") REFERENCES "government"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location" ADD CONSTRAINT "location_district_Id_fkey" FOREIGN KEY ("district_Id") REFERENCES "district"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location" ADD CONSTRAINT "location_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "type"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_location" ADD CONSTRAINT "project_location_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_location" ADD CONSTRAINT "project_location_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "location"("id") ON DELETE CASCADE ON UPDATE CASCADE;
