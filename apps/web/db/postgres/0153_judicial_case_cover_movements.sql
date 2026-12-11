-- Capa e andamentos de processo coletados por consulta (lookupCase), como a do MNI do PJe.
--
-- judicial_source_record passa a guardar a capa do processo: classe, assuntos, órgão julgador,
-- ajuizamento, nível de sigilo, valor da causa, partes e advogados. As partes são um vetor JSON de
-- {"name","pole"} e os advogados, de {"name","oab"}: nome e polo, nome e inscrição, e nada mais.
-- CPF, nome da mãe, data de nascimento, título de eleitor e endereço que a capa do tribunal traz
-- não têm coluna aqui e também não ficam no snapshot.
--
-- court_timezone é o fuso IANA em que os horários do tribunal foram lidos; o MNI manda hora local
-- sem deslocamento. collected_at é a última consulta de capa concluída: enquanto é nulo, o que a
-- consulta trouxer é carga histórica, não novidade.
ALTER TABLE judicial_source_record
  ADD COLUMN class_code TEXT,
  ADD COLUMN subject_codes TEXT,
  ADD COLUMN organ_name TEXT,
  ADD COLUMN filed_at TIMESTAMPTZ,
  ADD COLUMN secrecy_level BIGINT CHECK (secrecy_level IS NULL OR secrecy_level >= 0),
  ADD COLUMN claim_value DOUBLE PRECISION CHECK (claim_value IS NULL OR claim_value >= 0),
  ADD COLUMN parties TEXT,
  ADD COLUMN lawyers TEXT,
  ADD COLUMN court_timezone TEXT,
  ADD COLUMN collected_at TIMESTAMPTZ;

-- Os documentos que a fonte vincula a cada movimento, pelos identificadores dela (vetor JSON), e
-- o nível de sigilo que ela declara para o movimento.
ALTER TABLE judicial_movement
  ADD COLUMN linked_document_ids TEXT,
  ADD COLUMN secrecy_level BIGINT CHECK (secrecy_level IS NULL OR secrecy_level >= 0);

-- A leitura dos andamentos de um vínculo chega à capa pelo número do processo na instalação.
CREATE INDEX judicial_source_record_case ON judicial_source_record(office_id, installation_id, cnj_number)
  WHERE record_kind = 'case';
