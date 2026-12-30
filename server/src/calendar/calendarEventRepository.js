import { getPool } from '../db/pool.js';

export const CALENDAR_EVENT_LIMITS = {
  MAX_TITLE_LENGTH: 200,
  MAX_NOTE_LENGTH: 2000,
  ALLOWED_CATEGORIES: ['event', 'birthday', 'outing', 'reminder'],
};

function formatDateOnly(val) {
  if (!val) return null;
  if (typeof val === 'string') return val.slice(0, 10);
  if (val instanceof Date && !isNaN(val.getTime())) return val.toISOString().slice(0, 10);
  return null;
}

export function validateEventTitle(title) {
  if (typeof title !== 'string') {
    const err = new Error('Event title must be a string.');
    err.status = 400;
    throw err;
  }
  const trimmed = title.trim();
  if (!trimmed) {
    const err = new Error('Event title cannot be empty.');
    err.status = 400;
    throw err;
  }
  if (trimmed.length > CALENDAR_EVENT_LIMITS.MAX_TITLE_LENGTH) {
    const err = new Error(`Event title cannot exceed ${CALENDAR_EVENT_LIMITS.MAX_TITLE_LENGTH} characters.`);
    err.status = 400;
    throw err;
  }
  return trimmed;
}

export function validateEventDate(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const err = new Error('Field "eventDate" must be in YYYY-MM-DD format.');
    err.status = 400;
    throw err;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    const err = new Error('Field "eventDate" must be a valid calendar date.');
    err.status = 400;
    throw err;
  }
  return dateStr;
}

export function validateEventStartTime(startTime) {
  if (startTime === undefined || startTime === null || startTime === '') return null;
  if (typeof startTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(startTime.trim())) {
    const err = new Error('Field "startTime" must be in HH:MM format.');
    err.status = 400;
    throw err;
  }
  return startTime.trim().slice(0, 5);
}

export function validateEventCategory(category) {
  if (category === undefined || category === null) return 'event';
  if (typeof category !== 'string' || !CALENDAR_EVENT_LIMITS.ALLOWED_CATEGORIES.includes(category.toLowerCase())) {
    const err = new Error(`Category must be one of: ${CALENDAR_EVENT_LIMITS.ALLOWED_CATEGORIES.join(', ')}.`);
    err.status = 400;
    throw err;
  }
  return category.toLowerCase();
}

export function validateEventNote(note) {
  if (note === undefined || note === null) return null;
  if (typeof note !== 'string') {
    const err = new Error('Event note must be a string.');
    err.status = 400;
    throw err;
  }
  const trimmed = note.trim();
  if (!trimmed) return null;
  if (trimmed.length > CALENDAR_EVENT_LIMITS.MAX_NOTE_LENGTH) {
    const err = new Error(`Event note cannot exceed ${CALENDAR_EVENT_LIMITS.MAX_NOTE_LENGTH} characters.`);
    err.status = 400;
    throw err;
  }
  return trimmed;
}

function mapEventRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    title: row.title,
    eventDate: formatDateOnly(row.event_date),
    startTime: row.start_time ? String(row.start_time).slice(0, 5) : null,
    category: row.category,
    note: row.note,
    isYearly: Boolean(row.is_yearly),
    createdAt: row.created_at ? row.created_at.toISOString() : null,
    updatedAt: row.updated_at ? row.updated_at.toISOString() : null,
  };
}

export async function createCalendarEvent({
  userId,
  workspaceId,
  title,
  eventDate,
  startTime = null,
  category = 'event',
  note = null,
  isYearly = false,
  pool = getPool(),
}) {
  const validTitle = validateEventTitle(title);
  const validDate = validateEventDate(eventDate);
  const validTime = validateEventStartTime(startTime);
  const validCategory = validateEventCategory(category);
  const validNote = validateEventNote(note);
  const validYearly = Boolean(isYearly);

  const result = await pool.query(
    `
    INSERT INTO calendar_events (user_id, workspace_id, title, event_date, start_time, category, note, is_yearly)
    VALUES ($1, $2, $3, $4::date, $5::time, $6, $7, $8)
    RETURNING *;
    `,
    [userId, workspaceId, validTitle, validDate, validTime, validCategory, validNote, validYearly]
  );

  return mapEventRow(result.rows[0]);
}

export async function findCalendarEventById({ id, userId, workspaceId, pool = getPool() }) {
  const result = await pool.query(
    `SELECT * FROM calendar_events WHERE id = $1 AND user_id = $2 AND workspace_id = $3;`,
    [id, userId, workspaceId]
  );
  return mapEventRow(result.rows[0]);
}

export async function updateCalendarEvent({
  id,
  userId,
  workspaceId,
  title,
  eventDate,
  startTime,
  category,
  note,
  isYearly,
  pool = getPool(),
}) {
  const existing = await findCalendarEventById({ id, userId, workspaceId, pool });
  if (!existing) return null;

  const finalTitle = title !== undefined ? validateEventTitle(title) : existing.title;
  const finalDate = eventDate !== undefined ? validateEventDate(eventDate) : existing.eventDate;
  const finalTime = startTime !== undefined ? validateEventStartTime(startTime) : existing.startTime;
  const finalCategory = category !== undefined ? validateEventCategory(category) : existing.category;
  const finalNote = note !== undefined ? validateEventNote(note) : existing.note;
  const finalYearly = isYearly !== undefined ? Boolean(isYearly) : existing.isYearly;

  const result = await pool.query(
    `
    UPDATE calendar_events
    SET
      title = $4,
      event_date = $5::date,
      start_time = $6::time,
      category = $7,
      note = $8,
      is_yearly = $9,
      updated_at = now()
    WHERE id = $1 AND user_id = $2 AND workspace_id = $3
    RETURNING *;
    `,
    [id, userId, workspaceId, finalTitle, finalDate, finalTime, finalCategory, finalNote, finalYearly]
  );

  return mapEventRow(result.rows[0]);
}

export async function deleteCalendarEvent({ id, userId, workspaceId, pool = getPool() }) {
  const result = await pool.query(
    `DELETE FROM calendar_events WHERE id = $1 AND user_id = $2 AND workspace_id = $3 RETURNING id;`,
    [id, userId, workspaceId]
  );
  return (result.rowCount ?? 0) > 0;
}

export async function findCalendarEventsInRange({ userId, workspaceId, start, end, pool = getPool() }) {
  const result = await pool.query(
    `
    SELECT *
    FROM calendar_events
    WHERE user_id = $1 AND workspace_id = $2
      AND (is_yearly = true OR (event_date >= $3::date AND event_date <= $4::date))
    ORDER BY start_time ASC NULLS LAST, created_at ASC;
    `,
    [userId, workspaceId, start, end]
  );
  return result.rows.map(mapEventRow);
}

export async function findCalendarEventsForDate({ userId, workspaceId, date, pool = getPool() }) {
  const monthDay = date.slice(5, 10);
  const result = await pool.query(
    `
    SELECT *
    FROM calendar_events
    WHERE user_id = $1 AND workspace_id = $2
      AND (
        (is_yearly = false AND event_date = $3::date)
        OR (is_yearly = true AND to_char(event_date, 'MM-DD') = $4)
      )
    ORDER BY start_time ASC NULLS LAST, created_at ASC;
    `,
    [userId, workspaceId, date, monthDay]
  );
  return result.rows.map(mapEventRow);
}
