CREATE TABLE "user_access_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"requested_by" text NOT NULL,
	"before_roles" "user_role"[] NOT NULL,
	"before_client_ids" text[] NOT NULL,
	"roles" "user_role"[] NOT NULL,
	"client_ids" text[] NOT NULL,
	CONSTRAINT "user_access_requests_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
ALTER TABLE "user_access_requests" ADD CONSTRAINT "user_access_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_access_requests" ADD CONSTRAINT "user_access_requests_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_access_requests_requester_idx" ON "user_access_requests" USING btree ("requested_by");
--> statement-breakpoint
WITH removed AS (
  DELETE FROM user_roles AS credit_role
  WHERE credit_role.role IN ('ANALYST', 'CHECKER') AND EXISTS (
    SELECT 1 FROM user_roles AS admin_role
    WHERE admin_role.user_id = credit_role.user_id AND admin_role.role = 'ADMIN'
  )
  RETURNING user_id, role
)
INSERT INTO audit_events (id, actor, action, entity_type, entity_id, payload_json)
SELECT 'aud_admin_role_cleanup_' || user_id, 'system:identity-migration',
  'USER_ACCESS_CONFLICT_REMOVED', 'user', user_id,
  jsonb_build_object('removedRoles', array_agg(role ORDER BY role))
FROM removed
GROUP BY user_id;
