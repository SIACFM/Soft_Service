-- DropIndex
DROP INDEX "activity_logs_action_created_at_idx";

-- DropIndex
DROP INDEX "activity_logs_user_id_created_at_idx";

-- DropIndex
DROP INDEX "audit_answers_question_id_idx";

-- DropIndex
DROP INDEX "audit_component_scores_component_id_idx";

-- DropIndex
DROP INDEX "audits_auditor_id_idx";

-- DropIndex
DROP INDEX "corrective_actions_due_at_idx";

-- DropIndex
DROP INDEX "project_services_service_id_idx";

-- AlterTable
ALTER TABLE "corrective_actions" ALTER COLUMN "created_at" SET DEFAULT now(),
ALTER COLUMN "due_at" SET DEFAULT (now() + interval '7 days');
