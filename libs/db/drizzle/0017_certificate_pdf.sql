CREATE TABLE "certificate_template" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"issuer_name" text NOT NULL,
	"logo_object_key" text,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "certificate" ADD COLUMN "pdf_object_key" text;
