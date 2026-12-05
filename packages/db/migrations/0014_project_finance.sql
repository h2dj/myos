ALTER TABLE "finance_budgets" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "finance_entries" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "finance_plans" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "finance_budgets" ADD CONSTRAINT "finance_budgets_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_entries" ADD CONSTRAINT "finance_entries_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_plans" ADD CONSTRAINT "finance_plans_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "finance_budgets_global_month_category_uq" ON "finance_budgets" USING btree ("user_id","workspace_id","month","category") WHERE "finance_budgets"."project_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "finance_budgets_project_month_category_uq" ON "finance_budgets" USING btree ("user_id","workspace_id","project_id","month","category") WHERE "finance_budgets"."project_id" is not null;--> statement-breakpoint
CREATE INDEX "finance_entries_project_idx" ON "finance_entries" USING btree ("user_id","project_id","occurred_on");