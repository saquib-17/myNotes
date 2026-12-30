-- Up Migration: Add recurring habit columns to tasks and create task_logs table
ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS is_recurring BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS recurrence_rule VARCHAR(20) NULL,
  ADD COLUMN IF NOT EXISTS recurrence_days SMALLINT[] NULL,
  ADD COLUMN IF NOT EXISTS target_count INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS start_time TIME NULL,
  ADD COLUMN IF NOT EXISTS end_time TIME NULL;

CREATE TABLE IF NOT EXISTS task_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  log_date DATE NOT NULL,
  completed_count INT NOT NULL DEFAULT 0,
  status VARCHAR(16) NOT NULL DEFAULT 'done',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (task_id, log_date)
);

CREATE INDEX IF NOT EXISTS idx_task_logs_user_workspace_date
  ON task_logs (user_id, workspace_id, log_date);

---

-- Down Migration
DROP INDEX IF EXISTS idx_task_logs_user_workspace_date;
DROP TABLE IF EXISTS task_logs;

ALTER TABLE tasks
  DROP COLUMN IF EXISTS end_time,
  DROP COLUMN IF EXISTS start_time,
  DROP COLUMN IF EXISTS target_count,
  DROP COLUMN IF EXISTS recurrence_days,
  DROP COLUMN IF EXISTS recurrence_rule,
  DROP COLUMN IF EXISTS is_recurring;
