-- Owner-only newsletter intake. No extension, updates or backfill of existing records.
CREATE TABLE news_settings (
 id uuid PRIMARY KEY REFERENCES workspaces(id), zone text NOT NULL DEFAULT 'America/Sao_Paulo',
 started timestamptz NOT NULL DEFAULT now(), last_day date, catalog integer NOT NULL DEFAULT 0
);
CREATE TABLE news_sources (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL REFERENCES workspaces(id),
 starter text, version integer NOT NULL DEFAULT 1, status text NOT NULL,
 config jsonb NOT NULL, due timestamptz, lease uuid, expires timestamptz,
 cursor_data jsonb NOT NULL DEFAULT '{}', failures int NOT NULL DEFAULT 0,
 last_result jsonb, created timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace,id), UNIQUE(workspace,starter)
);
CREATE UNIQUE INDEX news_endpoint ON news_sources(workspace,(config->>'endpoint'))
 WHERE status <> 'Removed' AND config->>'endpoint' <> '';
CREATE TABLE news_policies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL, source uuid NOT NULL,
 version integer NOT NULL, config jsonb NOT NULL, status text NOT NULL, created timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace,source,version), FOREIGN KEY(workspace,source) REFERENCES news_sources(workspace,id)
);
CREATE TABLE news_runs (
 id uuid PRIMARY KEY, workspace uuid NOT NULL, source uuid NOT NULL, version int NOT NULL,
 started timestamptz NOT NULL DEFAULT now(), finished timestamptz, mode text NOT NULL,
 summary jsonb NOT NULL DEFAULT '{}', FOREIGN KEY(workspace,source,version) REFERENCES news_policies(workspace,source,version)
);
CREATE INDEX news_runs_time ON news_runs(workspace,started DESC);
CREATE TABLE news_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL REFERENCES workspaces(id),
 identity_key text NOT NULL, created timestamptz NOT NULL DEFAULT now(), UNIQUE(workspace,id), UNIQUE(workspace,identity_key)
);
CREATE TABLE news_observations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL, source uuid NOT NULL, version integer NOT NULL,
 provider text NOT NULL, item uuid NOT NULL, run uuid NOT NULL REFERENCES news_runs(id),
 observed timestamptz NOT NULL DEFAULT clock_timestamp(), published timestamptz, data jsonb NOT NULL,
 matched boolean NOT NULL, reason text NOT NULL, search_text text NOT NULL,
 UNIQUE(workspace,id), FOREIGN KEY(workspace,item) REFERENCES news_items(workspace,id),
 FOREIGN KEY(workspace,source,version) REFERENCES news_policies(workspace,source,version)
);
CREATE INDEX news_occurrence ON news_observations(workspace,source,provider,observed DESC);
CREATE INDEX news_release_date ON news_observations(workspace,published,item);
CREATE INDEX news_metadata ON news_observations USING gin(to_tsvector('simple',search_text));
CREATE TABLE news_editions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL REFERENCES workspaces(id),
 issue uuid NOT NULL, day date NOT NULL, zone text NOT NULL, version integer NOT NULL, created timestamptz NOT NULL DEFAULT now(),
 entries uuid[] NOT NULL, coverage jsonb NOT NULL, UNIQUE(workspace,day,zone,version), UNIQUE(workspace,issue,version)
);
CREATE TABLE news_marks (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL, item uuid NOT NULL,
 state text NOT NULL DEFAULT 'Unread', saved boolean NOT NULL DEFAULT false,
 document uuid, idea uuid, research uuid, evidence uuid, updated timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace,item), FOREIGN KEY(workspace,item) REFERENCES news_items(workspace,id),
 FOREIGN KEY(workspace,document) REFERENCES documents(workspace,id),
 FOREIGN KEY(workspace,evidence) REFERENCES news_observations(workspace,id)
);
CREATE TABLE news_positions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL, edition uuid REFERENCES news_editions(id),
 item uuid NOT NULL, UNIQUE(workspace,edition),FOREIGN KEY(workspace,item) REFERENCES news_items(workspace,id)
);
