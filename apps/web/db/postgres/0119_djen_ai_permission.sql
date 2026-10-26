-- The Lume summarizes the publications collected by OAB. 0104 left the DJEN source's AI permission
-- unresolved, so the agent saw only "Publicação no DJEN para OAB ..." alerts and could not open the
-- text it was asked to summarize. DJEN communications are official acts published for anyone to
-- read (Resolução CNJ 455/2022); the office already caches them, and the platform owner decided on
-- 2026-10-26 that sending that cached text to the model is permitted. Documents and redistribution
-- stay unresolved. Only the installation 0104 seeded changes; operator installations keep theirs.
UPDATE judicial_source_installation SET permission_ai='permitido',
  permission_evidence=COALESCE(permission_evidence || ' ','') || 'AI processing of collected publication text permitted by the platform owner on 2026-10-26: DJEN communications are public official acts.',
  updated_at=CURRENT_TIMESTAMP
WHERE id='djen-public-oab-v1' AND permission_ai='nao_esclarecido';
