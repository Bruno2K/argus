CREATE TABLE owners (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 login text NOT NULL UNIQUE,
 display_name text NOT NULL,
 password_digest text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE workspaces (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id uuid NOT NULL UNIQUE REFERENCES owners(id) ON DELETE RESTRICT,
 name text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
