CREATE TABLE "public_demo_events" (
	"session_id" text NOT NULL,
	"kind" text NOT NULL,
	"id" text NOT NULL,
	"subject_id" text NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "public_demo_events_session_id_kind_id_pk" PRIMARY KEY("session_id","kind","id")
);
--> statement-breakpoint
ALTER TABLE "public_demo_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "public_demo_events_subject_idx" ON "public_demo_events" USING btree ("session_id","kind","subject_id");--> statement-breakpoint
CREATE INDEX "public_demo_events_expiry_idx" ON "public_demo_events" USING btree ("expires_at");--> statement-breakpoint
CREATE POLICY "public_demo_events_read" ON "public_demo_events" AS PERMISSIVE FOR SELECT TO public USING (true);--> statement-breakpoint
CREATE POLICY "public_demo_events_append" ON "public_demo_events" AS PERMISSIVE FOR INSERT TO public WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "public_demo_events_purge_expired" ON "public_demo_events" AS PERMISSIVE FOR DELETE TO public USING ("public_demo_events"."expires_at" <= statement_timestamp());--> statement-breakpoint
CREATE FUNCTION public.reject_expired_public_demo_event() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF NEW.expires_at <= clock_timestamp() THEN
    RAISE EXCEPTION 'Public demo session has expired' USING ERRCODE = 'P0225';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER public_demo_events_require_live_session
BEFORE INSERT ON public.public_demo_events
FOR EACH ROW EXECUTE FUNCTION public.reject_expired_public_demo_event();
