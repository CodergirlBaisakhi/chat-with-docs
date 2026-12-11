-- The exact supporting quote for each citation (verified verbatim against the chunk).
ALTER TABLE message_citations ADD COLUMN quote text;

-- How well the documents answered the question.
ALTER TABLE messages
  ADD COLUMN status text CHECK (status IN ('answered', 'partial', 'not_found'));

ALTER TABLE conversations ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX conversations_user_updated_idx ON conversations(user_id, updated_at DESC);
