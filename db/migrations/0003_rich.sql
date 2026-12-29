ALTER TABLE documents ADD COLUMN head integer NOT NULL DEFAULT 1;
CREATE TABLE revisions(
 id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
 workspace uuid NOT NULL, document uuid NOT NULL, version int NOT NULL,
 schema_version integer NOT NULL DEFAULT 1, body jsonb NOT NULL,
 author text NOT NULL, label text NOT NULL, created timestamptz NOT NULL DEFAULT now(),
 restored_from int,
 PRIMARY KEY(document,version),
 FOREIGN KEY(workspace,document) REFERENCES documents(workspace,id),
 FOREIGN KEY(document,restored_from) REFERENCES revisions(document,version)
);
CREATE FUNCTION first_body() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO revisions(workspace,document,version,body,author,label,created)
 SELECT NEW.workspace,NEW.id,1,jsonb_build_object('type','doc','content',jsonb_build_array(
 jsonb_build_object('type','paragraph','attrs',jsonb_build_object('id',gen_random_uuid())) ||
 CASE WHEN NEW.plain='' THEN '{}'::jsonb ELSE jsonb_build_object('content',jsonb_build_array(jsonb_build_object('type','text','text',NEW.plain))) END
 )),o.display_name,'Original',NEW.captured FROM workspaces w JOIN owners o ON o.id=w.owner_id WHERE w.id=NEW.workspace;
 RETURN NEW;
END $$;
CREATE TRIGGER init_document AFTER INSERT OR UPDATE OF plain ON documents FOR EACH ROW EXECUTE FUNCTION first_body();
UPDATE documents SET plain=plain;
DROP TRIGGER init_document ON documents;
CREATE TRIGGER init_document AFTER INSERT ON documents FOR EACH ROW EXECUTE FUNCTION first_body();
ALTER TABLE documents ADD FOREIGN KEY(id,head) REFERENCES revisions(document,version) DEFERRABLE INITIALLY DEFERRED;
CREATE FUNCTION immutable_content() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Published revisions are immutable'; END $$;
CREATE TRIGGER immutable_revision BEFORE UPDATE OR DELETE ON revisions FOR EACH ROW EXECUTE FUNCTION immutable_content();
CREATE TABLE drafts(
 id uuid PRIMARY KEY, workspace uuid NOT NULL, document uuid NOT NULL,
 base int NOT NULL, seq int NOT NULL, body jsonb NOT NULL, schema_version int NOT NULL DEFAULT 1,
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','proposed','approved','rejected','published','discarded')),
 label text NOT NULL DEFAULT '', saved timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(workspace,document) REFERENCES documents(workspace,id),
 FOREIGN KEY(document,base) REFERENCES revisions(document,version)
);
CREATE INDEX drafts_for_doc ON drafts(document,state);
CREATE TABLE files(
 id uuid PRIMARY KEY,workspace uuid NOT NULL,document uuid NOT NULL,
 name text NOT NULL,mime text NOT NULL,size int NOT NULL,sha text NOT NULL,
 FOREIGN KEY(workspace,document) REFERENCES documents(workspace,id)
);
