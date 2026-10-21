-- Revisao humana dos exemplos (gold seeds) usados no ajuste fino do modelo de redacao.
-- Os exemplos sao conteudo de plataforma (estatico no codigo); aqui ficam apenas as
-- revisoes, sempre derivadas da sessao: office_id e user_id nunca vem do cliente.
-- reviewer_name/reviewer_email sao um retrato da conta no momento da revisao,
-- para o dataset exportado identificar quem aprovou cada exemplo.
CREATE TABLE dataset_review (
  office_id TEXT NOT NULL REFERENCES office(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  reviewer_name TEXT NOT NULL DEFAULT '' CHECK (length(reviewer_name) <= 200),
  reviewer_email TEXT NOT NULL DEFAULT '' CHECK (length(reviewer_email) <= 320),
  example_id TEXT NOT NULL CHECK (length(example_id) BETWEEN 1 AND 128),
  task TEXT NOT NULL CHECK (task IN ('GERAR', 'REVISAR', 'RESUMIR')),
  verdict TEXT NOT NULL CHECK (verdict IN ('approved', 'approved_with_corrections', 'rejected')),
  score_legal INTEGER NOT NULL CHECK (score_legal BETWEEN 1 AND 5),
  score_fidelity INTEGER NOT NULL CHECK (score_fidelity BETWEEN 1 AND 5),
  score_structure INTEGER NOT NULL CHECK (score_structure BETWEEN 1 AND 5),
  score_writing INTEGER NOT NULL CHECK (score_writing BETWEEN 1 AND 5),
  score_usefulness INTEGER NOT NULL CHECK (score_usefulness BETWEEN 1 AND 5),
  issue_tags JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(issue_tags) = 'array'),
  think_rating TEXT NOT NULL CHECK (think_rating IN ('adequate', 'inadequate', 'not_applicable')),
  confidence TEXT NOT NULL CHECK (confidence IN ('high', 'medium', 'low')),
  corrected_assistant TEXT NOT NULL DEFAULT '' CHECK (length(corrected_assistant) <= 200000),
  comments TEXT NOT NULL DEFAULT '' CHECK (length(comments) <= 10000),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (office_id, user_id, example_id)
);
CREATE INDEX dataset_review_example ON dataset_review(example_id);
CREATE INDEX dataset_review_office_recent ON dataset_review(office_id, updated_at DESC);
