-- Append-only analysis of one canonical release. Never overwrite publisher metadata.
CREATE TABLE news_analysis (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace uuid NOT NULL, item uuid NOT NULL, observation uuid NOT NULL,
 version integer NOT NULL CHECK(version>0), body text NOT NULL CHECK(length(body) between 1 and 6000),
 actor text NOT NULL, created timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(workspace,item,version),
 FOREIGN KEY(workspace,item) REFERENCES news_items(workspace,id),
 FOREIGN KEY(workspace,observation) REFERENCES news_observations(workspace,id)
);
CREATE INDEX news_story_history ON news_observations(workspace,item,observed DESC);
CREATE INDEX news_idea_sources ON news_ideas USING gin(sources);
-- Preserve explicit schedules and all historical policies, opt-ins and cursors.
WITH changed AS (
 UPDATE news_sources SET config=jsonb_set(config,'{minutes}','30'),version=version+1,
 due=CASE WHEN status='Active' AND failures=0 THEN least(due,now()+interval '30 minutes') ELSE due END
 WHERE starter IS NOT NULL AND config->>'minutes'='240' AND lease IS NULL
 AND status='Active' AND config->>'kind' IN ('Feed','YouTube','Candidate')
 RETURNING workspace,id,version,config,status
)
INSERT INTO news_policies(workspace,source,version,config,status)
 SELECT workspace,id,version,config,status FROM changed;
