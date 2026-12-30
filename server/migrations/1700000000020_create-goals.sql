-- Up Migration: Create goals table for monthly/weekly/quarterly roadmap tracking
CREATE TABLE IF NOT EXISTS goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title VARCHAR(200) NOT NULL,
  description TEXT NULL,
  period_type VARCHAR(16) NOT NULL DEFAULT 'month' CHECK (period_type IN ('month', 'week', 'quarter', 'custom')),
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  target_value INT NOT NULL DEFAULT 1,
  current_value INT NOT NULL DEFAULT 0,
  unit VARCHAR(40) NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'archived')),
  color VARCHAR(20) NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_goals_user_workspace_period
  ON goals (user_id, workspace_id, period_start, period_end);

---

-- Down Migration
DROP INDEX IF EXISTS idx_goals_user_workspace_period;
DROP TABLE IF EXISTS goals;
