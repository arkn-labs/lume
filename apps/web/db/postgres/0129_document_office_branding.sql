ALTER TABLE ai_artifact
  ADD COLUMN include_office_header BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN include_office_template BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE case_page
  ADD COLUMN include_office_header BOOLEAN NOT NULL DEFAULT FALSE;
