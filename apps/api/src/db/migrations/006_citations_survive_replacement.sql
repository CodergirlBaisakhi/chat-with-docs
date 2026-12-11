-- A citation must outlive its passage. When a document version is replaced, its chunks are
-- deleted, but the answers that used it must stay linked to the DOCUMENT so that deleting
-- the document later still finds and blanks them.
ALTER TABLE message_citations ALTER COLUMN chunk_id DROP NOT NULL;
ALTER TABLE message_citations DROP CONSTRAINT message_citations_chunk_id_fkey;
ALTER TABLE message_citations
  ADD CONSTRAINT message_citations_chunk_id_fkey
  FOREIGN KEY (chunk_id) REFERENCES chunks(id) ON DELETE SET NULL;
