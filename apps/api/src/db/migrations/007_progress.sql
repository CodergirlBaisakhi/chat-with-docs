-- Where a version is in processing, so the UI can show real progress instead of a bare spinner.
ALTER TABLE document_versions
  ADD COLUMN progress_stage text CHECK (progress_stage IN ('reading', 'indexing')),
  ADD COLUMN progress_done  int,
  ADD COLUMN progress_total int;
