-- Client capabilities are independent of owner sessions. Never snapshot the verifier table.
CREATE TABLE assistant_clients (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL REFERENCES workspaces(id),
 label text NOT NULL, documents uuid[] NOT NULL, folders uuid[] NOT NULL,
 permission text NOT NULL CHECK(permission IN ('read','idea','append')),
 created timestamptz NOT NULL DEFAULT now(), revoked timestamptz,
 UNIQUE(workspace,id), CHECK(cardinality(documents)+cardinality(folders)>0)
);
CREATE TABLE assistant_keys (
 client uuid PRIMARY KEY REFERENCES assistant_clients(id), verifier text NOT NULL UNIQUE
);
CREATE TABLE assistant_reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL REFERENCES workspaces(id),
 client uuid, request jsonb NOT NULL, sources jsonb NOT NULL,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected')),
 created timestamptz NOT NULL DEFAULT now(), decided timestamptz, result jsonb, previous uuid,
 FOREIGN KEY(workspace,client) REFERENCES assistant_clients(workspace,id),
 UNIQUE(workspace,id), FOREIGN KEY(workspace,previous) REFERENCES assistant_reviews(workspace,id) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX assistant_queue ON assistant_reviews(workspace,state,created DESC);
CREATE TABLE assistant_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL REFERENCES workspaces(id),
 client uuid, action text NOT NULL, allowed boolean NOT NULL, created timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(workspace,client) REFERENCES assistant_clients(workspace,id)
);
CREATE INDEX assistant_history ON assistant_events(workspace,created DESC);
