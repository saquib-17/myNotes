-- Up Migration: Create calendar_events table for birthdays, outings, events, and reminders
CREATE TABLE IF NOT EXISTS calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title VARCHAR(200) NOT NULL,
  event_date DATE NOT NULL,
  start_time TIME NULL,
  category VARCHAR(24) NOT NULL DEFAULT 'event' CHECK (category IN ('event', 'birthday', 'outing', 'reminder')),
  note TEXT NULL,
  is_yearly BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_calendar_events_user_workspace_date
  ON calendar_events (user_id, workspace_id, event_date);

---

-- Down Migration
DROP INDEX IF EXISTS idx_calendar_events_user_workspace_date;
DROP TABLE IF EXISTS calendar_events;
