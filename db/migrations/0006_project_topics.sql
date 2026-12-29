-- Preserve every existing node and all creation-time briefs. Current briefs are
-- projected from the ordinary thread memberships below a registered topic.
ALTER TABLE nodes DROP CONSTRAINT nodes_system_key_check,
  ADD CONSTRAINT nodes_system_key_check CHECK (system_key IN ('Newsletters','Research','Projects'));

CREATE TABLE project_topics (
  workspace uuid NOT NULL,
  id uuid PRIMARY KEY,
  topic uuid NOT NULL UNIQUE,
  FOREIGN KEY(workspace,id) REFERENCES projects(workspace,id),
  FOREIGN KEY(workspace,topic) REFERENCES nodes(workspace,id)
);
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON project_topics
  FOR EACH ROW EXECUTE FUNCTION immutable_content();

CREATE OR REPLACE FUNCTION seed_areas() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO nodes(workspace,kind,name,system_key,position)
    SELECT NEW.id,'area',n,n,p FROM (VALUES('Newsletters',10),('Research',20),('Projects',25)) AS s(n,p);
  RETURN NEW;
END $$;

-- Never adopt a manual collection. A conflicting reserved name aborts the
-- transaction, leaving the existing library intact.
INSERT INTO nodes(workspace,kind,name,system_key,position)
  SELECT id,'area','Projects','Projects',25 FROM workspaces;

-- Classify only explicitly affiliated documents. Imported series carry a
-- source heading in the published revision and a type/tag on the document.
CREATE FUNCTION brief_section(tags text[], title text, heading text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN tags && ARRAY['evidência visual','evidence','screenshots','evidência']
      OR heading IN ('Inventário de capturas','M1 · Validation report') THEN 'Evidence'
    WHEN tags && ARRAY['history','histórico','changelog'] OR heading='Registro de origem'
      OR ('dashboard-import'=ANY(tags) AND split_part(title,' · ',2) IN
        ('Fonte, histórico e evidências','Proveniência, escopo e mapa de IDs')) THEN 'History'
    WHEN 'dashboard-import'=ANY(tags) AND split_part(title,' · ',2) IN
      ('README','M1','M2','M3','DAXTER') THEN 'Specs & notes'
    WHEN tags && ARRAY['roadmap','sprints','planning']
      OR ('dashboard-import'=ANY(tags) AND
        (heading ~* '(roadmap|execution plan|plano operacional de sprints)'
         OR split_part(title,' · ',2) ~* '(roadmap|execution-plan|plano-de-sprints)')) THEN 'Roadmap'
    ELSE 'Specs & notes'
  END
$$;

CREATE FUNCTION register_project_topic(p projects) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  root uuid;
  folder uuid;
  label text := left(p.name,120);
  suffix text;
  attempt integer := 0;
BEGIN
  SELECT id INTO STRICT root FROM nodes WHERE workspace=p.workspace AND system_key='Projects';
  -- Projects may share names and allow longer names than library topics.
  WHILE EXISTS (SELECT 1 FROM nodes WHERE workspace=p.workspace AND parent=root AND lower(name)=lower(label)) LOOP
    attempt := attempt+1;
    suffix := ' · '||left(p.id::text,8)||CASE WHEN attempt>1 THEN '-'||attempt ELSE '' END;
    label := left(p.name,120-length(suffix))||suffix;
  END LOOP;
  INSERT INTO nodes(workspace,kind,parent,name,day)
    VALUES(p.workspace,'topic',root,label,p.created::date) RETURNING id INTO folder;
  INSERT INTO project_topics(workspace,id,topic) VALUES(p.workspace,p.id,folder);
  INSERT INTO nodes(workspace,kind,parent,name,position,day)
    SELECT p.workspace,'thread',folder,n,pos,p.created::date FROM
    (VALUES ('Roadmap',10),('Specs & notes',20),('History',30),('Evidence',40)) sections(n,pos);
  INSERT INTO memberships(workspace,thread,document)
    SELECT p.workspace,t.id,d.id FROM documents d
    JOIN revisions r ON r.workspace=d.workspace AND r.document=d.id AND r.version=d.head
    JOIN nodes t ON t.workspace=d.workspace AND t.parent=folder
      AND t.name=brief_section(d.tags,d.title,r.body#>>'{content,0,content,0,text}')
    WHERE d.workspace=p.workspace AND d.id=ANY(p.docs);
END $$;

SELECT register_project_topic(p) FROM projects p ORDER BY p.created,p.id;
CREATE FUNCTION new_project_topic() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM register_project_topic(NEW);
  RETURN NEW;
END $$;
CREATE TRIGGER project_defaults AFTER INSERT ON projects FOR EACH ROW EXECUTE FUNCTION new_project_topic();
