-- PJe do TJPE, 1º grau: consulta pública de capa e andamentos por número CNJ (MNI 2.2.2,
-- consultarProcesso, sem credencial). Ficha em db/sources/tjpe-pje-1g.json; descoberta e testes em
-- docs/plano-pje-tjpe.md.
--
-- Entra habilitada, como a fonte do DJEN (0104): o responsável pelo produto autorizou consulta e
-- armazenamento em 2026-12-11. Documentos, exibição a terceiros e envio a IA ficam restritos.
-- O 2º grau não entra aqui: só o contrato dele foi conferido, nenhuma consulta foi testada.
INSERT INTO judicial_source_installation(
  id,kind,court_code,court_name,degree,system,purpose,base_url,contract_version,auth_kind,
  discovery_status,permission_query,permission_cache,permission_documents,permission_redistribution,permission_ai,
  permission_evidence,allowed_hosts,
  enabled,live_transport_enabled,rate_limit_per_minute,daily_request_budget,documentation_url,documentation_reviewed_at,notes
) SELECT 'tjpe-pje-1g-mni-v1','mni','TJPE','Tribunal de Justiça de Pernambuco',
  'first','pje','case_tracking','https://pjemni.app.tjpe.jus.br/1g/servico-intercomunicacao-2.2.2',
  'MNI 2.2.2; contrato fixado em 2026-12-11','none','pilot','permitido','permitido','restrito','restrito','restrito',
  'https://portal.tjpe.jus.br/web/transparencia/tic/dados-abertos publica este serviço para acesso automatizado por sistemas externos (Res. CNJ 215/2015, art. 6º, § 4º, III), verificado em 2026-12-11. A página não informa limites nem condições de armazenamento. Decisão do responsável pelo produto em 2026-12-11: consulta e armazenamento permitidos; documentos, exibição a terceiros e envio a IA restritos até resposta da SETIC.',
  '["pjemni.app.tjpe.jus.br"]',1,1,5,200,'https://portal.tjpe.jus.br/web/transparencia/tic/dados-abertos',CURRENT_TIMESTAMP,
  'Só consultarProcesso, por número CNJ: capa e andamentos de processos públicos. Não devolve documentos dos autos; processo em segredo de justiça responde como não encontrado. Sem avisos pendentes, teor de comunicação, manifestação ou confirmação de recebimento.'
WHERE NOT EXISTS(SELECT 1 FROM judicial_source_installation
  WHERE kind='mni' AND court_code='TJPE' AND degree='first' AND purpose='case_tracking')
ON CONFLICT DO NOTHING;
