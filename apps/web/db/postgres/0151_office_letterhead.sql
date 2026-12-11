-- The office's own stationery: a full A4 page image that exported PDFs are written over, and the
-- box the text may use on it, in millimetres from each edge.
ALTER TABLE office_profile
  ADD COLUMN letterhead BYTEA CHECK (letterhead IS NULL OR octet_length(letterhead) <= 2097152),
  ADD COLUMN letterhead_type TEXT CHECK (letterhead_type IS NULL OR letterhead_type IN ('image/png', 'image/jpeg')),
  ADD COLUMN letterhead_version TEXT,
  ADD COLUMN letterhead_top SMALLINT NOT NULL DEFAULT 42 CHECK (letterhead_top BETWEEN 10 AND 110),
  ADD COLUMN letterhead_bottom SMALLINT NOT NULL DEFAULT 28 CHECK (letterhead_bottom BETWEEN 10 AND 110),
  ADD COLUMN letterhead_side SMALLINT NOT NULL DEFAULT 20 CHECK (letterhead_side BETWEEN 10 AND 50);
