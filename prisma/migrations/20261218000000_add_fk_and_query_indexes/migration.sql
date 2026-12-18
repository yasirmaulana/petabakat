-- DropIndex
DROP INDEX "otp_codes_phone_idx";

-- CreateIndex
CREATE INDEX "child_natural_responses_survey_id_idx" ON "child_natural_responses"("survey_id");

-- CreateIndex
CREATE INDEX "children_parent_id_idx" ON "children"("parent_id");

-- CreateIndex
CREATE INDEX "commissions_partner_id_status_idx" ON "commissions"("partner_id", "status");

-- CreateIndex
CREATE INDEX "otp_codes_phone_created_at_idx" ON "otp_codes"("phone", "created_at");

-- CreateIndex
CREATE INDEX "pdf_reports_survey_id_idx" ON "pdf_reports"("survey_id");

-- CreateIndex
CREATE INDEX "school_classes_school_id_idx" ON "school_classes"("school_id");

-- CreateIndex
CREATE INDEX "school_users_school_id_idx" ON "school_users"("school_id");

-- CreateIndex
CREATE INDEX "survey_students_school_class_id_idx" ON "survey_students"("school_class_id");

-- CreateIndex
CREATE INDEX "surveys_parent_id_created_at_idx" ON "surveys"("parent_id", "created_at");

-- CreateIndex
CREATE INDEX "surveys_child_id_idx" ON "surveys"("child_id");

-- CreateIndex
CREATE INDEX "surveys_voucher_id_idx" ON "surveys"("voucher_id");

-- CreateIndex
CREATE INDEX "surveys_school_id_idx" ON "surveys"("school_id");

-- CreateIndex
CREATE INDEX "vouchers_partner_id_created_at_idx" ON "vouchers"("partner_id", "created_at");


-- Index unik ganda (dibuat manual di 20250820000000_add_processing_status);
-- surveys_public_id_key sudah menjamin keunikan public_id.
DROP INDEX IF EXISTS "idx_surveys_public_id_unique";
