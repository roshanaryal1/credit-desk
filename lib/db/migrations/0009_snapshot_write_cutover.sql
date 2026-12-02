SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
-- Apply only to new inserts. Historical v1 through v4 payloads stay immutable.
CREATE FUNCTION enforce_snapshot_write_format() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.schema_version <> 5 THEN
    RAISE EXCEPTION 'New decision snapshots require schema version 5' USING ERRCODE = '23514';
  END IF;
  IF NEW.sha256 COLLATE "C" !~ '^[0-9a-f]{64}$'
     OR NEW.prev_sha256 COLLATE "C" !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid decision snapshot hash format' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER decision_snapshots_write_format BEFORE INSERT ON decision_snapshots
FOR EACH ROW EXECUTE FUNCTION enforce_snapshot_write_format();
