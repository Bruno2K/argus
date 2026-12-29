-- Planning writes never update the knowledge tables. Only accepted scope becomes a roadmap.
CREATE TABLE ideas (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL REFERENCES workspaces(id),
 title text NOT NULL, note text NOT NULL, pins jsonb NOT NULL, created timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE plan_editions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL REFERENCES workspaces(id),
 plan uuid NOT NULL, version int NOT NULL CHECK(version>0), fields jsonb NOT NULL, ideas uuid[] NOT NULL,
 actor text NOT NULL, created timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(workspace,plan,version)
);
CREATE TABLE projects (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace uuid NOT NULL REFERENCES workspaces(id),
 name text NOT NULL, domain text NOT NULL, summary text NOT NULL, links jsonb NOT NULL, docs uuid[] NOT NULL,
 created timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(workspace,id)
);
CREATE TABLE proposals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace uuid NOT NULL REFERENCES workspaces(id),
 draft uuid NOT NULL, edition int NOT NULL CHECK(edition>0),
 project uuid, blueprint jsonb, base uuid, reason text NOT NULL, scope jsonb NOT NULL,
 actor text NOT NULL, created timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(workspace,id),UNIQUE(workspace,draft,edition),
 CHECK((project IS NULL)<>(blueprint IS NULL)),
 FOREIGN KEY(workspace,project) REFERENCES projects(workspace,id)
);
CREATE TABLE decisions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL, proposal uuid NOT NULL UNIQUE,
 result text NOT NULL CHECK(result IN ('Approved','Rejected')), actor text NOT NULL, reason text NOT NULL,
 created timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(workspace,proposal) REFERENCES proposals(workspace,id)
);
CREATE TABLE roadmaps(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace uuid NOT NULL,project uuid NOT NULL,
 version int NOT NULL CHECK(version>0), proposal uuid NOT NULL UNIQUE, predecessor uuid,
 actor text NOT NULL,reason text NOT NULL,scope jsonb NOT NULL,created timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(project,version),UNIQUE(workspace,project,id),
 CHECK((predecessor IS NULL)=(version=1)),
 FOREIGN KEY(workspace,project) REFERENCES projects(workspace,id),
 FOREIGN KEY(workspace,proposal) REFERENCES proposals(workspace,id),
 FOREIGN KEY(workspace,project,predecessor) REFERENCES roadmaps(workspace,project,id)
);
ALTER TABLE proposals ADD FOREIGN KEY(workspace,project,base) REFERENCES roadmaps(workspace,project,id) DEFERRABLE INITIALLY DEFERRED;
CREATE TABLE work_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace uuid NOT NULL,project uuid NOT NULL,
 roadmap uuid NOT NULL, item uuid NOT NULL, spec uuid NOT NULL, version int NOT NULL,
 seq int NOT NULL CHECK(seq>0), actor text NOT NULL, action text NOT NULL, note text NOT NULL,
 state jsonb NOT NULL,created timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(project,item,seq), FOREIGN KEY(workspace,project,roadmap) REFERENCES roadmaps(workspace,project,id)
);
CREATE INDEX events_by_workspace ON work_events(workspace,project,version);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['ideas','plan_editions','projects','proposals','decisions','roadmaps','work_events'] LOOP
 EXECUTE format('CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION immutable_content()',t);
 END LOOP;
END $$;
