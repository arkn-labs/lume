-- The parties the DJEN names as recipients of each communication ("destinatarios", with their
-- pole), so a proceeding not linked to a case reads by its parties instead of by a class that many
-- proceedings share. A JSON array of {"name","pole"} with pole 'active', 'passive' or null; null
-- when the source named nobody, and the screens then fall back to the class.
ALTER TABLE judicial_publication ADD COLUMN parties TEXT;

-- Publications already collected get them from the raw page kept in their snapshot, as in 0120.
-- A payload that is not a JSON object with items is skipped, never cast.
UPDATE judicial_publication p SET parties=d.parties
FROM (
  SELECT DISTINCT ON (p2.id) p2.id,
    (SELECT jsonb_agg(jsonb_build_object(
        'name', left(regexp_replace(btrim(party->>'nome'), '\s+', ' ', 'g'), 300),
        'pole', CASE upper(left(btrim(party->>'polo'), 1)) WHEN 'A' THEN 'active' WHEN 'P' THEN 'passive' END
      ) ORDER BY position)
      FROM jsonb_array_elements(item->'destinatarios') WITH ORDINALITY AS t(party, position)
      WHERE position<=20 AND jsonb_typeof(party)='object' AND btrim(COALESCE(party->>'nome',''))<>'')::text AS parties
  FROM judicial_publication p2
  JOIN judicial_source_installation i ON i.id=p2.installation_id AND i.kind='djen'
  JOIN judicial_snapshot s ON s.id=p2.snapshot_id AND s.office_id=p2.office_id
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN s.payload IS JSON OBJECT AND jsonb_typeof(s.payload::jsonb->'items')='array'
    THEN s.payload::jsonb->'items' ELSE '[]'::jsonb END) AS item
  WHERE item->>'id'=p2.source_publication_id AND jsonb_typeof(item->'destinatarios')='array'
  ORDER BY p2.id
) d
WHERE d.id=p.id AND d.parties IS NOT NULL;
