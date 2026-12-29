-- Preserve existing restricted clients and their original permissions.
ALTER TABLE assistant_clients
 ADD COLUMN whole boolean NOT NULL DEFAULT false,
 ADD COLUMN capabilities text[] NOT NULL DEFAULT '{}',
 DROP CONSTRAINT assistant_clients_check,
 ADD CONSTRAINT explicit_scope CHECK(
 (whole AND cardinality(documents)+cardinality(folders)=0) OR
 (NOT whole AND cardinality(documents)+cardinality(folders)>0));
CREATE TABLE client_receipts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL,
 client uuid NOT NULL, request uuid NOT NULL, operation text NOT NULL,
 fingerprint text NOT NULL, result jsonb NOT NULL, created timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(client,request), FOREIGN KEY(workspace,client) REFERENCES assistant_clients(workspace,id)
);
CREATE INDEX receipt_output ON client_receipts(workspace,operation,(result->>'id'));
CREATE TABLE client_archives(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL, client uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('document','collection')), target uuid NOT NULL,
 title text NOT NULL, stamp text NOT NULL, reason text NOT NULL, created timestamptz NOT NULL DEFAULT now(),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected','restored')),
 FOREIGN KEY(workspace,client) REFERENCES assistant_clients(workspace,id)
);
CREATE TABLE portfolio_edits(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL REFERENCES workspaces(id),
 kind text NOT NULL CHECK(kind IN ('idea','project')), target uuid NOT NULL, version int NOT NULL,
 data jsonb NOT NULL, actor text NOT NULL, created timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(workspace,kind,target,version)
);
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON portfolio_edits FOR EACH ROW EXECUTE FUNCTION immutable_content();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON client_receipts FOR EACH ROW EXECUTE FUNCTION immutable_content();
CREATE VIEW current_projects AS
 SELECT p.id,p.workspace,coalesce(e.data->>'name',p.name) name,p.domain,
 coalesce(e.data->>'summary',p.summary) summary,coalesce(e.data->'links',p.links) links,p.docs,p.created,
 coalesce(e.version,1) as edition
 FROM projects p LEFT JOIN LATERAL (SELECT data,version FROM portfolio_edits WHERE workspace=p.workspace
 AND target=p.id AND kind='project' ORDER BY version DESC LIMIT 1) e ON true;
CREATE VIEW current_ideas AS
 SELECT i.id,i.workspace,coalesce(e.data->>'title',i.title) title,coalesce(e.data->>'note',i.note) note,
 i.pins,i.created,coalesce(e.version,1) as edition
 FROM ideas i LEFT JOIN LATERAL (SELECT data,version FROM portfolio_edits WHERE workspace=i.workspace
 AND target=i.id AND kind='idea' ORDER BY version DESC LIMIT 1) e ON true;
