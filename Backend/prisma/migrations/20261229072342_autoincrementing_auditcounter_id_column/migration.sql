-- AlterTable
CREATE SEQUENCE audit_counter_id_seq;
ALTER TABLE "audit_counter" ALTER COLUMN "id" SET DEFAULT nextval('audit_counter_id_seq');
ALTER SEQUENCE audit_counter_id_seq OWNED BY "audit_counter"."id";

-- AlterTable
ALTER TABLE "corrective_actions" ALTER COLUMN "created_at" SET DEFAULT now(),
ALTER COLUMN "due_at" SET DEFAULT (now() + interval '7 days');
