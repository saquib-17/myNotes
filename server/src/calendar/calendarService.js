import { getPool } from '../db/pool.js';
import {
  isTaskScheduledForDate,
  findTodayTasksAndHabits,
  getTodayUtcString,
} from '../tasks/taskRepository.js';
import {
  findCalendarEventsInRange,
  findCalendarEventsForDate,
} from './calendarEventRepository.js';

function validateDateParam(dateStr, fieldName = 'date') {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const err = new Error(`Query parameter "${fieldName}" must be in YYYY-MM-DD format.`);
    err.status = 400;
    throw err;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    const err = new Error(`Query parameter "${fieldName}" must be a valid calendar date.`);
    err.status = 400;
    throw err;
  }
  return dateStr;
}

function enumerateDates(startStr, endStr) {
  const [sy, sm, sd] = startStr.split('-').map(Number);
  const [ey, em, ed] = endStr.split('-').map(Number);
  const start = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));

  const diffDays = Math.round((end - start) / 86400000);
  if (diffDays < 0) {
    const err = new Error('"end" date must be on or after "start" date.');
    err.status = 400;
    throw err;
  }
  if (diffDays > 93) {
    const err = new Error('Calendar range cannot exceed 93 days.');
    err.status = 400;
    throw err;
  }

  const dates = [];
  for (let i = 0; i <= diffDays; i += 1) {
    const d = new Date(Date.UTC(sy, sm - 1, sd + i));
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}

function formatDateOnly(val) {
  if (!val) return null;
  if (typeof val === 'string') return val.slice(0, 10);
  if (val instanceof Date && !isNaN(val.getTime())) return val.toISOString().slice(0, 10);
  return null;
}

/**
 * Aggregates per-day discipline summaries and active goals for a date range.
 */
export async function getCalendarRange({
  userId,
  workspaceId,
  start,
  end,
  pool = getPool(),
}) {
  const validStart = validateDateParam(start, 'start');
  const validEnd = validateDateParam(end, 'end');
  const dateList = enumerateDates(validStart, validEnd);

  const [recurringRes, logsRes, oneOffRes, revRes, goalsRes, events] = await Promise.all([
    pool.query(
      `
      SELECT
        id,
        title,
        is_recurring AS "isRecurring",
        recurrence_rule AS "recurrenceRule",
        recurrence_days AS "recurrenceDays",
        target_count AS "targetCount"
      FROM tasks
      WHERE user_id = $1 AND workspace_id = $2 AND deleted_at IS NULL AND is_recurring = true;
      `,
      [userId, workspaceId]
    ),
    pool.query(
      `
      SELECT
        task_id AS "taskId",
        to_char(log_date, 'YYYY-MM-DD') AS "logDate",
        completed_count AS "completedCount",
        status
      FROM task_logs
      WHERE user_id = $1 AND workspace_id = $2
        AND log_date >= $3::date AND log_date <= $4::date;
      `,
      [userId, workspaceId, validStart, validEnd]
    ),
    pool.query(
      `
      SELECT
        to_char(due_date, 'YYYY-MM-DD') AS "dueDate",
        status
      FROM tasks
      WHERE user_id = $1 AND workspace_id = $2 AND deleted_at IS NULL
        AND is_recurring = false
        AND due_date >= $3::date AND due_date <= $4::date;
      `,
      [userId, workspaceId, validStart, validEnd]
    ),
    pool.query(
      `
      SELECT
        to_char(next_review_at, 'YYYY-MM-DD') AS "nextReviewAt"
      FROM revision_items
      WHERE user_id = $1 AND workspace_id = $2 AND deleted_at IS NULL
        AND status != 'revised'
        AND next_review_at >= $3::date AND next_review_at <= $4::date;
      `,
      [userId, workspaceId, validStart, validEnd]
    ),
    pool.query(
      `
      SELECT
        id, title, description, period_type AS "periodType",
        period_start AS "periodStart", period_end AS "periodEnd",
        target_value AS "targetValue", current_value AS "currentValue",
        unit, status, color
      FROM goals
      WHERE user_id = $1 AND workspace_id = $2
        AND status != 'archived'
        AND period_start <= $4::date AND period_end >= $3::date
      ORDER BY period_start ASC, created_at ASC;
      `,
      [userId, workspaceId, validStart, validEnd]
    ),
    findCalendarEventsInRange({ userId, workspaceId, start: validStart, end: validEnd, pool }),
  ]);

  const logsByTaskAndDate = new Map();
  for (const row of logsRes.rows) {
    logsByTaskAndDate.set(`${row.taskId}:${row.logDate}`, row);
  }

  const oneOffByDate = new Map();
  for (const row of oneOffRes.rows) {
    if (!oneOffByDate.has(row.dueDate)) oneOffByDate.set(row.dueDate, { total: 0, done: 0 });
    const entry = oneOffByDate.get(row.dueDate);
    entry.total += 1;
    if (row.status === 'completed') entry.done += 1;
  }

  const revByDate = new Map();
  for (const row of revRes.rows) {
    revByDate.set(row.nextReviewAt, (revByDate.get(row.nextReviewAt) || 0) + 1);
  }

  const eventsByDate = new Map();
  for (const ev of events || []) {
    if (ev.isYearly) {
      const mmdd = ev.eventDate.slice(5, 10);
      for (const dateStr of dateList) {
        if (dateStr.slice(5, 10) === mmdd) {
          if (!eventsByDate.has(dateStr)) eventsByDate.set(dateStr, []);
          eventsByDate.get(dateStr).push(ev);
        }
      }
    } else {
      if (!eventsByDate.has(ev.eventDate)) eventsByDate.set(ev.eventDate, []);
      eventsByDate.get(ev.eventDate).push(ev);
    }
  }

  const days = {};
  for (const dateStr of dateList) {
    let habitsTotal = 0;
    let habitsDone = 0;
    for (const habit of recurringRes.rows) {
      if (isTaskScheduledForDate(habit, dateStr)) {
        habitsTotal += 1;
        const log = logsByTaskAndDate.get(`${habit.id}:${dateStr}`);
        if (log && (log.status === 'done' || log.completedCount >= (habit.targetCount || 1))) {
          habitsDone += 1;
        }
      }
    }
    const oneOff = oneOffByDate.get(dateStr) || { total: 0, done: 0 };
    const revisionsDue = revByDate.get(dateStr) || 0;
    const dayEvents = eventsByDate.get(dateStr) || [];
    const eventCategories = Array.from(new Set(dayEvents.map((e) => e.category)));

    days[dateStr] = {
      date: dateStr,
      habitsDone,
      habitsTotal,
      tasksDue: oneOff.total,
      tasksDone: oneOff.done,
      revisionsDue,
      eventsCount: dayEvents.length,
      eventCategories,
    };
  }

  const goals = goalsRes.rows.map((g) => ({
    ...g,
    periodStart: formatDateOnly(g.periodStart),
    periodEnd: formatDateOnly(g.periodEnd),
  }));

  return {
    start: validStart,
    end: validEnd,
    days,
    goals,
    events: events || [],
  };
}

/**
 * Returns the full agenda for a single day: time-blocked habits, one-off tasks,
 * due revision items, and active goals covering that date.
 */
export async function getCalendarDay({
  userId,
  workspaceId,
  date = getTodayUtcString(),
  pool = getPool(),
}) {
  const validDate = validateDateParam(date, 'date');
  const todayUtc = getTodayUtcString();

  const [todayTasksData, revRes, goalsRes, events] = await Promise.all([
    findTodayTasksAndHabits({ userId, workspaceId, date: validDate, pool }),
    pool.query(
      `
      SELECT
        id, title, details, subject, status,
        interval_days AS "intervalDays",
        to_char(next_review_at, 'YYYY-MM-DD') AS "nextReviewAt",
        review_count AS "reviewCount",
        source_url AS "sourceUrl"
      FROM revision_items
      WHERE user_id = $1 AND workspace_id = $2 AND deleted_at IS NULL
        AND status != 'revised'
        AND ${validDate <= todayUtc ? '(next_review_at IS NULL OR next_review_at <= $3::date)' : 'next_review_at = $3::date'}
      ORDER BY next_review_at ASC NULLS FIRST, created_at ASC;
      `,
      [userId, workspaceId, validDate]
    ),
    pool.query(
      `
      SELECT
        id, title, description, period_type AS "periodType",
        period_start AS "periodStart", period_end AS "periodEnd",
        target_value AS "targetValue", current_value AS "currentValue",
        unit, status, color
      FROM goals
      WHERE user_id = $1 AND workspace_id = $2
        AND status != 'archived'
        AND period_start <= $3::date AND period_end >= $3::date
      ORDER BY period_start ASC, created_at ASC;
      `,
      [userId, workspaceId, validDate]
    ),
    findCalendarEventsForDate({ userId, workspaceId, date: validDate, pool }),
  ]);

  const goals = goalsRes.rows.map((g) => ({
    ...g,
    periodStart: formatDateOnly(g.periodStart),
    periodEnd: formatDateOnly(g.periodEnd),
  }));

  return {
    date: validDate,
    habits: todayTasksData.habits || [],
    oneOffTasks: todayTasksData.oneOffTasks || [],
    revisions: revRes.rows,
    goals,
    events: events || [],
    summary: {
      ...(todayTasksData.summary || {}),
      revisionsDue: revRes.rows.length,
      activeGoals: goals.filter((g) => g.status === 'active').length,
      eventsCount: (events || []).length,
    },
  };
}
