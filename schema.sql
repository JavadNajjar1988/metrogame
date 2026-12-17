BEGIN;
CREATE TABLE platform(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), body jsonb NOT NULL);
CREATE TABLE venues(id text PRIMARY KEY, slug text NOT NULL UNIQUE);
CREATE TABLE documents(
 venue_id text NOT NULL REFERENCES venues(id), name text NOT NULL, body jsonb NOT NULL,
 PRIMARY KEY(venue_id,name)
);
CREATE TABLE legacy_archive(name text PRIMARY KEY, body jsonb NOT NULL);
CREATE TABLE changes(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 venue_id text, document text NOT NULL, operation text NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT now(), transaction_id bigint DEFAULT txid_current()
);
CREATE FUNCTION log_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
 IF TG_TABLE_NAME = 'documents' THEN
   INSERT INTO public.changes(venue_id,document,operation) VALUES(NEW.venue_id,NEW.name,TG_OP);
 ELSE
   INSERT INTO public.changes(document,operation) VALUES('platform',TG_OP);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER documents_audit AFTER INSERT OR UPDATE ON documents FOR EACH ROW EXECUTE FUNCTION log_change();
CREATE TRIGGER platform_audit AFTER INSERT OR UPDATE ON platform FOR EACH ROW EXECUTE FUNCTION log_change();
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents FORCE ROW LEVEL SECURITY;
CREATE POLICY venue_filter ON documents USING (venue_id=current_setting('app.venue',true))
 WITH CHECK (venue_id=current_setting('app.venue',true));
GRANT SELECT,UPDATE ON platform TO metro_app;
GRANT SELECT,INSERT,UPDATE ON venues TO metro_app;
GRANT SELECT,INSERT,UPDATE ON documents TO metro_app;
COMMIT;
