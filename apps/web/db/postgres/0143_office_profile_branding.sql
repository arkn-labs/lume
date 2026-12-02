-- Structured office profile (practice areas, writing tone, contact details, visual identity/logo)
-- and cached DOCX template inspection metadata (typography + validation warnings).
CREATE TABLE office_profile (
  office_id TEXT PRIMARY KEY REFERENCES office(id) ON DELETE CASCADE,
  legal_areas JSONB NOT NULL DEFAULT '[]'::jsonb,
  practice_summary TEXT NOT NULL DEFAULT '' CHECK (length(practice_summary) <= 600),
  writing_tone TEXT NOT NULL DEFAULT '' CHECK (writing_tone IN ('', 'formal_tradicional', 'direto_objetivo', 'tecnico_enxuto', 'consultivo_acessivel')),
  society_registration TEXT NOT NULL DEFAULT '' CHECK (length(society_registration) <= 80),
  address TEXT NOT NULL DEFAULT '' CHECK (length(address) <= 240),
  phone TEXT NOT NULL DEFAULT '' CHECK (length(phone) <= 40),
  email TEXT NOT NULL DEFAULT '' CHECK (length(email) <= 160),
  website TEXT NOT NULL DEFAULT '' CHECK (length(website) <= 160),
  footer_text TEXT NOT NULL DEFAULT '' CHECK (length(footer_text) <= 240),
  header_variant TEXT NOT NULL DEFAULT 'logo-left' CHECK (header_variant IN ('logo-left', 'two-column', 'simple', 'minimal')),
  brand_color TEXT NOT NULL DEFAULT '' CHECK (brand_color = '' OR brand_color ~ '^#[0-9A-Fa-f]{6}$'),
  logo BYTEA CHECK (logo IS NULL OR octet_length(logo) <= 524288),
  logo_type TEXT CHECK (logo_type IS NULL OR logo_type IN ('image/png', 'image/jpeg', 'image/webp')),
  logo_version TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE agent_document_template
  ADD COLUMN typography_json JSONB,
  ADD COLUMN validation_warnings_json JSONB NOT NULL DEFAULT '[]'::jsonb;
