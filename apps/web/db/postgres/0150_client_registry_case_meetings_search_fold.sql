-- Search compares text with accents and case aside: both the stored value and the query fold here.
-- The letters match src/lib/search-fold.ts; decomposed accents (U+0300...) are dropped.
CREATE FUNCTION lume_fold(value TEXT) RETURNS TEXT
LANGUAGE SQL IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT lower(translate(value,
    'ÁÀÂÃÄÅáàâãäåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñÝýÿ' || U&'\0300\0301\0302\0303\0308\030A\0327',
    'aaaaaaaaaaaaeeeeeeeeiiiiiiiioooooooooouuuuuuuuccnnyyy'))
$$;

-- Where a meeting happens: an address or a call link.
ALTER TABLE agenda_activity ADD COLUMN location TEXT CHECK (location IS NULL OR length(location) BETWEEN 1 AND 500);

-- The client's CPF or CNPJ, kept masked (000.000.000-00 or 00.000.000/0000-00).
ALTER TABLE crm_client ADD COLUMN document TEXT CHECK (document IS NULL
  OR document ~ '^[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2}$' OR document ~ '^[0-9]{2}\.[0-9]{3}\.[0-9]{3}/[0-9]{4}-[0-9]{2}$');

-- A client typed into a case lived only on the case, so Clientes never listed it. Each case with a
-- client name and no linked client joins the registry: linked to the office's client of the same name,
-- or to a new active client. Only contact data in a shape the registry accepts is copied; the case
-- keeps its own copy untouched.
CREATE TEMP TABLE case_client_backfill ON COMMIT DROP AS
SELECT k.id AS case_id, k.office_id, k.updated_at, trim(k.client_name) AS name, lume_fold(trim(k.client_name)) AS folded,
  CASE WHEN length(trim(k.client_email)) <= 200
    AND trim(k.client_email) ~ '^(?:[A-Za-z0-9_''+-]+\.)*[A-Za-z0-9_''+-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$'
    THEN trim(k.client_email) END AS email,
  regexp_replace(coalesce(k.client_phone, ''), '[^0-9]', '', 'g') AS phone_digits,
  regexp_replace(coalesce(k.client_document, ''), '[^0-9]', '', 'g') AS document_digits,
  coalesce(trim(k.client_notes), '') AS notes
FROM vault_case k
WHERE k.deleted_at IS NULL AND length(trim(coalesce(k.client_name, ''))) BETWEEN 2 AND 180
  AND NOT EXISTS (SELECT 1 FROM crm_client_case l WHERE l.case_id = k.id AND l.office_id = k.office_id);

UPDATE case_client_backfill SET phone_digits = substr(phone_digits, 3)
WHERE length(phone_digits) IN (12, 13) AND phone_digits LIKE '55%';

INSERT INTO crm_client(id, office_id, name, email, phone, document, notes, stage, version, created_at, updated_at)
SELECT DISTINCT ON (b.office_id, b.folded) gen_random_uuid()::text, b.office_id, b.name, b.email,
  CASE WHEN b.phone_digits ~ '^[1-9]{2}9[0-9]{8}$' THEN '(' || substr(b.phone_digits, 1, 2) || ') ' || substr(b.phone_digits, 3, 5) || '-' || substr(b.phone_digits, 8)
    WHEN b.phone_digits ~ '^[1-9]{2}[2-5][0-9]{7}$' THEN '(' || substr(b.phone_digits, 1, 2) || ') ' || substr(b.phone_digits, 3, 4) || '-' || substr(b.phone_digits, 7) END,
  CASE WHEN length(b.document_digits) = 11 THEN substr(b.document_digits, 1, 3) || '.' || substr(b.document_digits, 4, 3) || '.' || substr(b.document_digits, 7, 3) || '-' || substr(b.document_digits, 10)
    WHEN length(b.document_digits) = 14 THEN substr(b.document_digits, 1, 2) || '.' || substr(b.document_digits, 3, 3) || '.' || substr(b.document_digits, 6, 3) || '/' || substr(b.document_digits, 9, 4) || '-' || substr(b.document_digits, 13) END,
  b.notes, 'active', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM case_client_backfill b
WHERE NOT EXISTS (SELECT 1 FROM crm_client c WHERE c.office_id = b.office_id AND lume_fold(trim(c.name)) = b.folded)
ORDER BY b.office_id, b.folded, b.updated_at DESC, b.case_id;

INSERT INTO crm_client_case(office_id, client_id, case_id)
SELECT b.office_id, c.id, b.case_id
FROM case_client_backfill b
JOIN LATERAL (SELECT c.id FROM crm_client c WHERE c.office_id = b.office_id AND lume_fold(trim(c.name)) = b.folded
  ORDER BY c.created_at, c.id LIMIT 1) c ON TRUE
ON CONFLICT DO NOTHING;
