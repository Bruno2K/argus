-- Append-only decisions. A Watchlist entry points to the exact source observation.
CREATE TABLE news_watch (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL REFERENCES workspaces(id),
 item uuid NOT NULL, observation uuid NOT NULL, version integer NOT NULL CHECK (version>0),
 important boolean NOT NULL, reason text NOT NULL, actor text NOT NULL,
 created timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(workspace,item,version),
 FOREIGN KEY(workspace,item) REFERENCES news_items(workspace,id),
 FOREIGN KEY(workspace,observation) REFERENCES news_observations(workspace,id)
);
CREATE UNIQUE INDEX IF NOT EXISTS news_idea_scope ON ideas(workspace,id);
CREATE TABLE news_ideas (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL REFERENCES workspaces(id),
 request uuid NOT NULL, fingerprint text NOT NULL, actor text NOT NULL,
 idea uuid NOT NULL, sources jsonb NOT NULL, created timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(workspace,request), FOREIGN KEY(workspace,idea) REFERENCES ideas(workspace,id)
);
