-- What the DJEN says about each communication beyond its text: the court ("TRT6"), the organ
-- ("CEJUSC Olinda"), the class ("Ação trabalhista - rito ordinário"), the kind of communication
-- ("Intimação") and the act ("Sentença (Outras)"). Processos groups and names publications with
-- them, and Início lists the day's publications by proceeding. Values are kept as the source
-- wrote them; the screens tidy them for reading.
ALTER TABLE judicial_publication
  ADD COLUMN court_acronym TEXT,
  ADD COLUMN organ_name TEXT,
  ADD COLUMN class_name TEXT,
  ADD COLUMN communication_kind TEXT,
  ADD COLUMN document_kind TEXT;

-- Publications already collected get the same fields from the raw page kept in their snapshot.
-- A payload that is not a JSON object with items is skipped, never cast.
UPDATE judicial_publication p SET
  court_acronym=NULLIF(btrim(d.item->>'siglaTribunal'),''),
  organ_name=NULLIF(btrim(d.item->>'nomeOrgao'),''),
  class_name=NULLIF(btrim(d.item->>'nomeClasse'),''),
  communication_kind=NULLIF(btrim(d.item->>'tipoComunicacao'),''),
  document_kind=NULLIF(btrim(d.item->>'tipoDocumento'),'')
FROM (
  SELECT DISTINCT ON (p2.id) p2.id, item
  FROM judicial_publication p2
  JOIN judicial_source_installation i ON i.id=p2.installation_id AND i.kind='djen'
  JOIN judicial_snapshot s ON s.id=p2.snapshot_id AND s.office_id=p2.office_id
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN s.payload IS JSON OBJECT AND jsonb_typeof(s.payload::jsonb->'items')='array'
    THEN s.payload::jsonb->'items' ELSE '[]'::jsonb END) AS item
  WHERE item->>'id'=p2.source_publication_id
  ORDER BY p2.id
) d
WHERE d.id=p.id;
