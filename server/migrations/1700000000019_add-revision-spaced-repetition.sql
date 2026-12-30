-- Up Migration: Add spaced-repetition scheduling fields to revision_items
ALTER TABLE revision_items
  ADD COLUMN IF NOT EXISTS interval_days INT NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS next_review_at DATE NULL,
  ADD COLUMN IF NOT EXISTS review_count INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_reviewed_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS source_url TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_revision_items_user_workspace_due
  ON revision_items (user_id, workspace_id, next_review_at)
  WHERE deleted_at IS NULL;

---

-- Down Migration
DROP INDEX IF EXISTS idx_revision_items_user_workspace_due;

ALTER TABLE revision_items
  DROP COLUMN IF EXISTS source_url,
  DROP COLUMN IF EXISTS last_reviewed_at,
  DROP COLUMN IF EXISTS review_count,
  DROP COLUMN IF EXISTS next_review_at,
  DROP COLUMN IF EXISTS interval_days;
