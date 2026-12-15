-- CreateEnum user_role
CREATE TYPE "user_role" AS ENUM ('admin', 'user');

-- CreateEnum permission_kind 
CREATE TYPE "permission_kind" AS ENUM ('page', 'action');

-- CreateEnum ca_severity
CREATE TYPE "ca_severity" AS ENUM ('critical', 'major', 'minor');

-- CreateEnum ca_status
CREATE TYPE "ca_status" AS ENUM ('opened', 'in_progress', 'closed');

-- DropTable
DROP TABLE "User";

-- CreateTable users
CREATE TABLE "users" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "user_role" NOT NULL DEFAULT 'user',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "failed_attempts" SMALLINT NOT NULL DEFAULT 0,
    "locked_at" TIMESTAMPTZ(6),
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable permissions
CREATE TABLE "permissions" (
    "code" TEXT NOT NULL,
    "kind" "permission_kind" NOT NULL,
    "label" TEXT NOT NULL,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("code")
);

-- CreateTable user_permissions
CREATE TABLE "user_permissions" (
    "user_id" INTEGER NOT NULL,
    "permission_code" TEXT NOT NULL,

    CONSTRAINT "user_permissions_pkey" PRIMARY KEY ("user_id","permission_code")
);

-- CreateTable projects
CREATE TABLE "projects" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "location" TEXT,
    "target_score" DECIMAL(5,2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable project_users
CREATE TABLE "project_users" (
    "project_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,

    CONSTRAINT "project_users_pkey" PRIMARY KEY ("project_id","user_id")
);

-- CreateTable services
CREATE TABLE "services" (
    "id" SMALLSERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_ar" TEXT NOT NULL,

    CONSTRAINT "services_pkey" PRIMARY KEY ("id")
);

-- CreateTable project_services
CREATE TABLE "project_services" (
    "project_id" INTEGER NOT NULL,
    "service_id" SMALLINT NOT NULL,

    CONSTRAINT "project_services_pkey" PRIMARY KEY ("project_id","service_id")
);

-- CreateTable service_components
CREATE TABLE "service_components" (
    "id" SERIAL NOT NULL,
    "service_id" SMALLINT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_ar" TEXT NOT NULL,
    "weight" DECIMAL(5,2) NOT NULL,
    "sort_order" SMALLINT NOT NULL,

    CONSTRAINT "service_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable questions
CREATE TABLE "questions" (
    "id" SERIAL NOT NULL,
    "component_id" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "text_en" TEXT NOT NULL,
    "text_ar" TEXT NOT NULL,
    "weight" SMALLINT NOT NULL,
    "sort_order" SMALLINT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable audits
CREATE TABLE "audits" (
    "id" SERIAL NOT NULL,
    "audit_no" TEXT NOT NULL,
    "project_id" INTEGER NOT NULL,
    "service_id" SMALLINT NOT NULL,
    "auditor_id" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "observation" TEXT,
    "submitted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "service_score" DECIMAL(5,2) NOT NULL,

    CONSTRAINT "audits_pkey" PRIMARY KEY ("id")
);

-- CreateTable audit_component_scores
CREATE TABLE "audit_component_scores" (
    "audit_id" INTEGER NOT NULL,
    "component_id" INTEGER NOT NULL,
    "component_name_en" TEXT NOT NULL,
    "component_name_ar" TEXT NOT NULL,
    "original_weight" DECIMAL(5,2) NOT NULL,
    "adjusted_weight" DECIMAL(5,2) NOT NULL,
    "earned_points" INTEGER NOT NULL,
    "max_points" INTEGER NOT NULL,
    "score_percentage" DECIMAL(5,2),

    CONSTRAINT "audit_component_scores_pkey" PRIMARY KEY ("audit_id","component_id")
);

-- CreateTable audit_answers
CREATE TABLE "audit_answers" (
    "id" SERIAL NOT NULL,
    "audit_id" INTEGER NOT NULL,
    "question_id" INTEGER NOT NULL,
    "component_id" INTEGER NOT NULL,
    "question_code" TEXT NOT NULL,
    "question_text_en" TEXT NOT NULL,
    "question_text_ar" TEXT NOT NULL,
    "weight" SMALLINT NOT NULL,
    "rating" SMALLINT,
    "is_na" BOOLEAN NOT NULL DEFAULT false,
    "comment" TEXT,

    CONSTRAINT "audit_answers_pkey" PRIMARY KEY ("id")
);

-- CreateTable answer_images
CREATE TABLE "answer_images" (
    "id" SERIAL NOT NULL,
    "answer_id" INTEGER NOT NULL,
    "position" SMALLINT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "original_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,

    CONSTRAINT "answer_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable corrective_actions
CREATE TABLE "corrective_actions" (
    "id" SERIAL NOT NULL,
    "ca_no" TEXT NOT NULL,
    "project_id" INTEGER NOT NULL,
    "audit_id" INTEGER,
    "title" TEXT NOT NULL,
    "finding" TEXT NOT NULL,
    "severity" "ca_severity" NOT NULL,
    "assigned_to" TEXT NOT NULL,
    "status" "ca_status" NOT NULL DEFAULT 'opened',
    "created_by" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    "due_at" TIMESTAMPTZ(6) NOT NULL DEFAULT (now() + interval '7 days'),
    "closed_at" TIMESTAMPTZ(6),
    "closed_by" INTEGER,

    CONSTRAINT "corrective_actions_pkey" PRIMARY KEY ("id")
);

-- CreateTable ca_status_history
CREATE TABLE "ca_status_history" (
    "id" SERIAL NOT NULL,
    "ca_id" INTEGER NOT NULL,
    "from_status" "ca_status",
    "to_status" "ca_status" NOT NULL,
    "changed_by" INTEGER NOT NULL,
    "changed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ca_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable activity_logs
CREATE TABLE "activity_logs" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER,
    "user_name" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_ref" TEXT,
    "details" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_logs_pkey" PRIMARY KEY ("id")
);
 
 -- To Be Reviewed during development ya Gargoos :)

-- CreateIndex project_users_user_id_idx
CREATE INDEX "project_users_user_id_idx" ON "project_users"("user_id");

-- CreateIndex services_code_key
CREATE UNIQUE INDEX "services_code_key" ON "services"("code");

-- CreateIndex project_services_service_id_idx
CREATE INDEX "project_services_service_id_idx" ON "project_services"("service_id");

-- CreateIndex service_components_service_id_sort_order_key
CREATE UNIQUE INDEX "service_components_service_id_sort_order_key" ON "service_components"("service_id", "sort_order");

-- CreateIndex questions_code_key
CREATE UNIQUE INDEX "questions_code_key" ON "questions"("code");

-- CreateIndex questions_component_id_sort_order_key
CREATE UNIQUE INDEX "questions_component_id_sort_order_key" ON "questions"("component_id", "sort_order");

-- CreateIndex audits_audit_no_key
CREATE UNIQUE INDEX "audits_audit_no_key" ON "audits"("audit_no");

-- CreateIndex audits_project_id_submitted_at_idx
CREATE INDEX "audits_project_id_submitted_at_idx" ON "audits"("project_id", "submitted_at" DESC);

-- CreateIndex audits_auditor_id_idx
CREATE INDEX "audits_auditor_id_idx" ON "audits"("auditor_id");

-- CreateIndex audit_component_scores_component_id_idx
CREATE INDEX "audit_component_scores_component_id_idx" ON "audit_component_scores"("component_id");

-- CreateIndex audit_answers_question_id_idx
CREATE INDEX "audit_answers_question_id_idx" ON "audit_answers"("question_id");

-- CreateIndex audit_answers_audit_id_question_id_key
CREATE UNIQUE INDEX "audit_answers_audit_id_question_id_key" ON "audit_answers"("audit_id", "question_id");

-- CreateIndex answer_images_storage_key_key
CREATE UNIQUE INDEX "answer_images_storage_key_key" ON "answer_images"("storage_key");

-- CreateIndex answer_images_answer_id_position_key
CREATE UNIQUE INDEX "answer_images_answer_id_position_key" ON "answer_images"("answer_id", "position");

-- CreateIndex corrective_actions_ca_no_key
CREATE UNIQUE INDEX "corrective_actions_ca_no_key" ON "corrective_actions"("ca_no");

-- CreateIndex corrective_actions_project_id_status_idx
CREATE INDEX "corrective_actions_project_id_status_idx" ON "corrective_actions"("project_id", "status");

-- CreateIndex corrective_actions_audit_id_idx
CREATE INDEX "corrective_actions_audit_id_idx" ON "corrective_actions"("audit_id");

-- CreateIndex corrective_actions_due_at_idx
CREATE INDEX "corrective_actions_due_at_idx" ON "corrective_actions"("due_at");

-- CreateIndex ca_status_history_ca_id_idx
CREATE INDEX "ca_status_history_ca_id_idx" ON "ca_status_history"("ca_id");

-- CreateIndex activity_logs_created_at_idx
CREATE INDEX "activity_logs_created_at_idx" ON "activity_logs"("created_at");

-- CreateIndex activity_logs_user_id_created_at_idx
CREATE INDEX "activity_logs_user_id_created_at_idx" ON "activity_logs"("user_id", "created_at");

-- CreateIndex activity_logs_action_created_at_idx
CREATE INDEX "activity_logs_action_created_at_idx" ON "activity_logs"("action", "created_at");

-- AddForeignKey
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_permission_code_fkey" FOREIGN KEY ("permission_code") REFERENCES "permissions"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_users" ADD CONSTRAINT "project_users_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_users" ADD CONSTRAINT "project_users_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_services" ADD CONSTRAINT "project_services_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_services" ADD CONSTRAINT "project_services_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_components" ADD CONSTRAINT "service_components_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "service_components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audits" ADD CONSTRAINT "audits_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audits" ADD CONSTRAINT "audits_project_id_service_id_fkey" FOREIGN KEY ("project_id", "service_id") REFERENCES "project_services"("project_id", "service_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audits" ADD CONSTRAINT "audits_auditor_id_fkey" FOREIGN KEY ("auditor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_component_scores" ADD CONSTRAINT "audit_component_scores_audit_id_fkey" FOREIGN KEY ("audit_id") REFERENCES "audits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_component_scores" ADD CONSTRAINT "audit_component_scores_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "service_components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_answers" ADD CONSTRAINT "audit_answers_audit_id_fkey" FOREIGN KEY ("audit_id") REFERENCES "audits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_answers" ADD CONSTRAINT "audit_answers_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_answers" ADD CONSTRAINT "audit_answers_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "service_components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answer_images" ADD CONSTRAINT "answer_images_answer_id_fkey" FOREIGN KEY ("answer_id") REFERENCES "audit_answers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_audit_id_fkey" FOREIGN KEY ("audit_id") REFERENCES "audits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_closed_by_fkey" FOREIGN KEY ("closed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ca_status_history" ADD CONSTRAINT "ca_status_history_ca_id_fkey" FOREIGN KEY ("ca_id") REFERENCES "corrective_actions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ca_status_history" ADD CONSTRAINT "ca_status_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Post-migration file 

-- ───────────── Number sequences (audit_no / ca_no are built by the app) ─────────────
-- audit_no = 'AUD-' || to_char(now() AT TIME ZONE 'Africa/Cairo','YYMMDD') || '-' || lpad(nextval('audit_no_seq')::text,3,'0')
-- ca_no    = 'CA-'  || lpad(nextval('ca_no_seq')::text,3,'0')
CREATE SEQUENCE audit_no_seq;
CREATE SEQUENCE ca_no_seq;

-- ───────────── users ─────────────
CREATE UNIQUE INDEX users_email_active_uq ON users (lower(email)) WHERE deleted_at IS NULL;
-- "One Admin account" (drop this if you ever need more than one)
CREATE UNIQUE INDEX users_single_admin_uq ON users (role) WHERE role = 'admin' AND deleted_at IS NULL;
ALTER TABLE users ADD CONSTRAINT users_failed_attempts_chk CHECK (failed_attempts >= 0);

-- ───────────── projects / config ─────────────
ALTER TABLE projects ADD CONSTRAINT projects_target_chk CHECK (target_score BETWEEN 0 AND 100);
ALTER TABLE service_components ADD CONSTRAINT service_components_weight_chk CHECK (weight > 0 AND weight <= 100);
ALTER TABLE questions ADD CONSTRAINT questions_weight_chk CHECK (weight BETWEEN 1 AND 5);

-- Component weights of one service must total 100. Deferred, so a seed/edit
-- transaction can touch several rows and is only checked at COMMIT.
CREATE FUNCTION check_component_weights() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  sid smallint := COALESCE(NEW.service_id, OLD.service_id);
  total numeric;
BEGIN
  SELECT COALESCE(SUM(weight), 0) INTO total FROM service_components WHERE service_id = sid;
  IF total <> 0 AND total <> 100 THEN
    RAISE EXCEPTION 'Component weights for service % total %, must be 100', sid, total;
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER service_components_weight_sum
  AFTER INSERT OR UPDATE OR DELETE ON service_components
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION check_component_weights();

-- ───────────── audits ─────────────
ALTER TABLE audits ADD CONSTRAINT audits_score_chk CHECK (service_score BETWEEN 0 AND 100);

ALTER TABLE audit_component_scores
  ADD CONSTRAINT acs_weights_chk CHECK (
    original_weight BETWEEN 0 AND 100 AND adjusted_weight BETWEEN 0 AND 100),
  ADD CONSTRAINT acs_points_chk CHECK (earned_points >= 0 AND earned_points <= max_points),
  -- N/A component <=> no rated points <=> no score <=> adjusted weight 0
  ADD CONSTRAINT acs_na_chk CHECK (
    (score_percentage IS NULL) = (max_points = 0)
    AND (max_points > 0 OR adjusted_weight = 0)),
  ADD CONSTRAINT acs_pct_chk CHECK (score_percentage IS NULL OR score_percentage BETWEEN 0 AND 100);

ALTER TABLE audit_answers
  ADD CONSTRAINT answers_weight_chk CHECK (weight BETWEEN 1 AND 5),
  -- N/A has no rating; otherwise rating is 0-3
  ADD CONSTRAINT answers_rating_chk CHECK (
    (is_na AND rating IS NULL) OR (NOT is_na AND rating BETWEEN 0 AND 3)),
  -- comment mandatory for ratings 0-2 (not for 3, not for N/A)
  ADD CONSTRAINT answers_comment_chk CHECK (
    is_na OR rating = 3 OR length(btrim(coalesce(comment, ''))) > 0);

ALTER TABLE answer_images
  ADD CONSTRAINT images_position_chk CHECK ("position" BETWEEN 1 AND 3),
  ADD CONSTRAINT images_size_chk CHECK (size_bytes > 0 AND size_bytes <= 10485760);

-- ───────────── corrective actions ─────────────
ALTER TABLE corrective_actions
  ADD CONSTRAINT ca_due_chk CHECK (due_at = created_at + interval '7 days'),
  -- closed_at / closed_by are set if and only if the CA is closed.
  -- If you reopen a CA, the app must clear both (ca_status_history keeps the trail).
  ADD CONSTRAINT ca_closed_chk CHECK (
    (status = 'closed') = (closed_at IS NOT NULL AND closed_by IS NOT NULL));

-- ───────────── Immutability (run once, with your app's DB role) ─────────────
-- Submitted audits can't be edited or deleted by the app. Project deletion still
-- cascades because FK actions run with the table owner's privileges (verify in a test).
-- A CA may only change status / closed_*.
--
-- REVOKE UPDATE, DELETE ON audits, audit_answers, audit_component_scores, answer_images FROM siac_app;
-- REVOKE UPDATE ON corrective_actions FROM siac_app;
-- GRANT  UPDATE (status, closed_at, closed_by) ON corrective_actions TO siac_app;
--
-- Activity-log retention: schedule daily
--   DELETE FROM activity_logs WHERE created_at < now() - interval '1 month';