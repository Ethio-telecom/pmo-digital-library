CREATE TABLE "employee" (
	"id" text PRIMARY KEY NOT NULL,
	"employee_number" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "employee" ADD CONSTRAINT "employee_id_user_id_fk" FOREIGN KEY ("id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "employee_employee_number_uidx" ON "employee" USING btree ("employee_number");