-- Speeds up the per-user feedback lookup in the GDPR data export.
CREATE INDEX "app_feedback_userId_idx" ON "app_feedback"("userId");
