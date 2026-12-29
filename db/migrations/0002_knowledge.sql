CREATE TABLE nodes(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace uuid NOT NULL REFERENCES workspaces(id),
 parent uuid,
 kind text NOT NULL CHECK(kind IN ('area','topic','thread')),
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
 position integer NOT NULL DEFAULT 0,
 day date NOT NULL DEFAULT current_date,
 system_key text CHECK(system_key IN ('Newsletters','Research')),
 archived boolean NOT NULL DEFAULT false,
 UNIQUE(workspace,id),
 UNIQUE(workspace,system_key),
 FOREIGN KEY(workspace,parent) REFERENCES nodes(workspace,id),
 CHECK ((kind='area')=(parent IS NULL)),
 CHECK (system_key IS NULL OR (kind='area' AND name=system_key AND NOT archived))
);
CREATE UNIQUE INDEX node_names ON nodes(workspace,parent,lower(name)) NULLS NOT DISTINCT;
CREATE FUNCTION seed_areas() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO nodes(workspace,kind,name,system_key,position)
 SELECT NEW.id,'area',n,n,p FROM (VALUES('Newsletters',10),('Research',20)) AS s(n,p);
 RETURN NEW;
END $$;
CREATE TRIGGER workspace_defaults AFTER INSERT ON workspaces FOR EACH ROW EXECUTE FUNCTION seed_areas();
INSERT INTO nodes(workspace,kind,name,system_key,position)
 SELECT w.id,'area',n,n,p FROM workspaces w CROSS JOIN (VALUES('Newsletters',10),('Research',20)) AS s(n,p);
CREATE TABLE documents(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL REFERENCES workspaces(id),
 title text NOT NULL, kind text NOT NULL CHECK(kind IN ('Page','Note')),
 plain text NOT NULL DEFAULT '', tags text[] NOT NULL DEFAULT '{}',
 captured timestamptz NOT NULL DEFAULT now(), archived boolean NOT NULL DEFAULT false,
 UNIQUE(workspace,id)
);
CREATE TABLE memberships(
 workspace uuid NOT NULL,thread uuid NOT NULL,document uuid NOT NULL,
 featured boolean NOT NULL DEFAULT false,
 PRIMARY KEY(thread,document),
 FOREIGN KEY(workspace,thread) REFERENCES nodes(workspace,id),
 FOREIGN KEY(workspace,document) REFERENCES documents(workspace,id)
);
CREATE UNIQUE INDEX one_primary ON memberships(thread) WHERE featured;
CREATE INDEX memberships_by_doc ON memberships(document);
CREATE INDEX by_workspace ON documents(workspace,captured DESC);
