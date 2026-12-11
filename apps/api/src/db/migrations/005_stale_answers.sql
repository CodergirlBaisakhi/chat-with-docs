-- An answer whose sources were replaced by a newer version of a document.
-- Its text is kept (the user may still want it) but it is labelled, never presented as current.
ALTER TABLE messages ADD COLUMN stale boolean NOT NULL DEFAULT false;
