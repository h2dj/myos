CREATE TABLE "period_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"from_date" date NOT NULL,
	"snapshot" jsonb NOT NULL,
	"went_well" text DEFAULT '' NOT NULL,
	"difficulties" text DEFAULT '' NOT NULL,
	"next_plan" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "period_reviews_kind" CHECK ("period_reviews"."kind" in ('week', 'month'))
);
--> statement-breakpoint
ALTER TABLE "period_reviews" ADD CONSTRAINT "period_reviews_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "period_reviews" ADD CONSTRAINT "period_reviews_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "period_reviews_period_uq" ON "period_reviews" USING btree ("user_id","kind","from_date");--> statement-breakpoint
CREATE INDEX "period_reviews_owner_idx" ON "period_reviews" USING btree ("user_id","workspace_id","from_date");--> statement-breakpoint
ALTER TABLE "period_reviews" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON TABLE public.period_reviews FROM anon; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL ON TABLE public.period_reviews FROM authenticated; END IF;
END $$;
