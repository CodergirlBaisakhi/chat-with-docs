-- How each chunk's text was obtained, so the UI can say how far to trust it.
--   text              : the file's own text layer (or a .docx/.txt)
--   vision            : AI transcription of a PDF page, checked against the text layer
--   vision_unverified : AI transcription of a scanned page with no text layer to check against
ALTER TABLE chunks
  ADD COLUMN extraction text NOT NULL DEFAULT 'text'
  CHECK (extraction IN ('text', 'vision', 'vision_unverified'));

-- Non-fatal problems found while processing a version, shown to the user.
ALTER TABLE document_versions ADD COLUMN warnings text[] NOT NULL DEFAULT '{}';
