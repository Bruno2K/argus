-- Approval freezes the rendered bytes alongside the exact cited state.
CREATE TABLE research_log (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL REFERENCES workspaces(id),
 report uuid NOT NULL, seq integer NOT NULL CHECK(seq>0), action text NOT NULL,
 actor text NOT NULL, created timestamptz NOT NULL DEFAULT clock_timestamp(),
 data jsonb NOT NULL, pdf text, UNIQUE(workspace,report,seq),
 CHECK ((action='approve')=(pdf IS NOT NULL))
);
CREATE INDEX research_thread ON research_log(workspace,(data->>'thread'));
CREATE TABLE import_log (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL REFERENCES workspaces(id),
 batch text NOT NULL, action text NOT NULL CHECK(action IN ('import','undo')),
 actor text NOT NULL, created timestamptz NOT NULL DEFAULT clock_timestamp(),
 data jsonb NOT NULL, UNIQUE(workspace,batch,action)
);
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON research_log FOR EACH ROW EXECUTE FUNCTION immutable_content();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON import_log FOR EACH ROW EXECUTE FUNCTION immutable_content();
