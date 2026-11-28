CREATE INDEX "certificate_issued_at_idx" ON "certificate" USING btree ("issued_at");--> statement-breakpoint
CREATE INDEX "enrollment_created_at_idx" ON "enrollment" USING btree ("created_at");