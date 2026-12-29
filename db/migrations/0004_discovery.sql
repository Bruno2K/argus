CREATE TABLE sections(
 workspace uuid NOT NULL,document uuid NOT NULL,anchor uuid NOT NULL,
 ordinal integer NOT NULL,heading text NOT NULL,content text NOT NULL,
 search tsvector GENERATED ALWAYS AS (to_tsvector('simple',content)) STORED,
 PRIMARY KEY (document,anchor),
 FOREIGN KEY(workspace,document) REFERENCES documents(workspace,id)
);
CREATE INDEX section_search ON sections USING gin(search);
CREATE FUNCTION index_head(w uuid,d uuid,b jsonb) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM sections WHERE document=d;
 INSERT INTO sections(workspace,document,anchor,ordinal,heading,content)
 WITH parts AS (
  SELECT (item->'attrs'->>'id')::uuid anchor,ord,
    item->>'type'='heading' AS title,
    concat_ws(' ',item->'attrs'->>'name',(SELECT string_agg(t#>>'{}',' ') FROM jsonb_path_query(item,'strict $.** ? (@.type() == "object" && exists(@.text)).text'::jsonpath,'{}',true) t)) AS txt
  FROM jsonb_array_elements(b->'content') WITH ORDINALITY AS n(item,ord)
 ), groups AS (
  SELECT *, count(*) FILTER(WHERE title) OVER(ORDER BY ord) AS section FROM parts
 )
 SELECT w,d,(array_agg(anchor ORDER BY ord))[1],min(ord),coalesce(max(txt) FILTER(WHERE title),'Introduction'),string_agg(txt,E'\n' ORDER BY ord)
 FROM groups GROUP BY section;
END $$;
CREATE FUNCTION published_sections() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN PERFORM index_head(NEW.workspace,NEW.document,NEW.body); RETURN NEW; END $$;
CREATE TRIGGER on_publication AFTER INSERT ON revisions FOR EACH ROW EXECUTE FUNCTION published_sections();
SELECT index_head(r.workspace,r.document,r.body) FROM revisions r JOIN documents d ON d.id=r.document AND d.head=r.version;
CREATE TABLE relations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace uuid NOT NULL,
 source uuid NOT NULL,target uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('References','Cites','Expands','Related')),
 version int,anchor uuid,
 CHECK(source<>target),
 CHECK((kind='Cites' AND version IS NOT NULL AND anchor IS NOT NULL) OR
       (kind<>'Cites' AND version IS NULL AND anchor IS NULL)),
 UNIQUE NULLS NOT DISTINCT (source,target,kind,version,anchor),
 FOREIGN KEY(workspace,source) REFERENCES documents(workspace,id),
 FOREIGN KEY(workspace,target) REFERENCES documents(workspace,id),
 FOREIGN KEY(target,version) REFERENCES revisions(document,version)
);
CREATE INDEX incoming_links ON relations(target);
