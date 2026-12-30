import { getPool } from '../db/pool.js';

export const TASK_LIMITS = {
  MIN_TITLE_LENGTH: 1,
  MAX_TITLE_LENGTH: 200,
  MAX_DETAILS_LENGTH: 5000,
  ALLOWED_PRIORITIES: ['none', 'low', 'medium', 'high'],
  ALLOWED_STATUSES: ['pending', 'completed'],
  ALLOWED_RECURRENCE_RULES: ['daily', 'weekdays', 'weekends', 'weekly', 'custom'],
  ALLOWED_LOG_STATUSES: ['pending', 'done', 'skipped'],
  MAX_TARGET_COUNT: 100,
};

/**
 * Validates and normalizes task title.
 */
export function validateAndNormalizeTaskTitle(title) {
  if (typeof title !== 'string') {
    const err = new Error('Task title must be a string.');
    err.status = 400;
    throw err;
  }
  const trimmed = title.trim();
  if (trimmed.length < TASK_LIMITS.MIN_TITLE_LENGTH) {
    const err = new Error('Task title is required and cannot be empty.');
    err.status = 400;
    throw err;
  }
  if (trimmed.length > TASK_LIMITS.MAX_TITLE_LENGTH) {
    const err = new Error(
      `Task title cannot exceed ${TASK_LIMITS.MAX_TITLE_LENGTH} characters.`
    );
    err.status = 400;
    throw err;
  }
  return trimmed;
}

/**
 * Validates and normalizes optional task details.
 */
export function validateAndNormalizeTaskDetails(details) {
  if (details === undefined || details === null) {
    return null;
  }
  if (typeof details !== 'string') {
    const err = new Error('Task details must be a string.');
    err.status = 400;
    throw err;
  }
  const trimmed = details.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.length > TASK_LIMITS.MAX_DETAILS_LENGTH) {
    const err = new Error(
      `Task details cannot exceed ${TASK_LIMITS.MAX_DETAILS_LENGTH} characters.`
    );
    err.status = 400;
    throw err;
  }
  return trimmed;
}

/**
 * Validates task priority.
 */
export function validateTaskPriority(priority) {
  if (priority === undefined || priority === null) {
    return 'none';
  }
  if (typeof priority !== 'string' || !TASK_LIMITS.ALLOWED_PRIORITIES.includes(priority.trim().toLowerCase())) {
    const err = new Error(
      `Task priority must be one of: ${TASK_LIMITS.ALLOWED_PRIORITIES.join(', ')}.`
    );
    err.status = 400;
    throw err;
  }
  return priority.trim().toLowerCase();
}

/**
 * Validates task status.
 */
export function validateTaskStatus(status) {
  if (status === undefined || status === null) {
    return 'pending';
  }
  if (typeof status !== 'string' || !TASK_LIMITS.ALLOWED_STATUSES.includes(status.trim().toLowerCase())) {
    const err = new Error(
      `Task status must be one of: ${TASK_LIMITS.ALLOWED_STATUSES.join(', ')}.`
    );
    err.status = 400;
    throw err;
  }
  return status.trim().toLowerCase();
}

/**
 * Validates optional task due date (YYYY-MM-DD format).
 */
export function validateTaskDueDate(dueDate) {
  if (dueDate === undefined || dueDate === null || dueDate === '') {
    return null;
  }
  if (typeof dueDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
    const err = new Error('Task due date must be in YYYY-MM-DD format.');
    err.status = 400;
    throw err;
  }
  const [year, month, day] = dueDate.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    const err = new Error('Task due date must be a valid calendar date.');
    err.status = 400;
    throw err;
  }
  return dueDate;
}

export function validateRecurrenceRule(rule) {
  if (rule === undefined || rule === null || rule === '') {
    return null;
  }
  if (typeof rule !== 'string' || !TASK_LIMITS.ALLOWED_RECURRENCE_RULES.includes(rule.trim().toLowerCase())) {
    const err = new Error(
      `Recurrence rule must be one of: ${TASK_LIMITS.ALLOWED_RECURRENCE_RULES.join(', ')}.`
    );
    err.status = 400;
    throw err;
  }
  return rule.trim().toLowerCase();
}

export function validateRecurrenceDays(days) {
  if (days === undefined || days === null) {
    return null;
  }
  if (!Array.isArray(days)) {
    const err = new Error('Recurrence days must be an array of weekday numbers (0-6).');
    err.status = 400;
    throw err;
  }
  const normalized = [];
  for (const d of days) {
    if (!Number.isInteger(d) || d < 0 || d > 6) {
      const err = new Error('Each recurrence day must be an integer between 0 (Sun) and 6 (Sat).');
      err.status = 400;
      throw err;
    }
    if (!normalized.includes(d)) normalized.push(d);
  }
  normalized.sort((a, b) => a - b);
  return normalized;
}

export function validateTargetCount(targetCount) {
  if (targetCount === undefined || targetCount === null) {
    return 1;
  }
  if (!Number.isInteger(targetCount) || targetCount < 1 || targetCount > TASK_LIMITS.MAX_TARGET_COUNT) {
    const err = new Error(`Target count must be an integer between 1 and ${TASK_LIMITS.MAX_TARGET_COUNT}.`);
    err.status = 400;
    throw err;
  }
  return targetCount;
}

export function validateTimeSlot(time) {
  if (time === undefined || time === null || time === '') {
    return null;
  }
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(time.trim())) {
    const err = new Error('Time must be in HH:MM format (24-hour).');
    err.status = 400;
    throw err;
  }
  return time.trim().slice(0, 5);
}

export function validateLogStatus(status) {
  if (status === undefined || status === null) {
    return 'done';
  }
  if (typeof status !== 'string' || !TASK_LIMITS.ALLOWED_LOG_STATUSES.includes(status.trim().toLowerCase())) {
    const err = new Error(
      `Log status must be one of: ${TASK_LIMITS.ALLOWED_LOG_STATUSES.join(', ')}.`
    );
    err.status = 400;
    throw err;
  }
  return status.trim().toLowerCase();
}

export function getTodayUtcString() {
  return new Date().toISOString().slice(0, 10);
}

function addDaysUtc(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function isTaskScheduledForDate(task, dateStr) {
  if (!task?.isRecurring) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const rule = task.recurrenceRule || 'daily';

  if (rule === 'daily') return true;
  if (rule === 'weekdays') return dayOfWeek >= 1 && dayOfWeek <= 5;
  if (rule === 'weekends') return dayOfWeek === 0 || dayOfWeek === 6;
  if (rule === 'weekly' || rule === 'custom') {
    if (Array.isArray(task.recurrenceDays) && task.recurrenceDays.length > 0) {
      return task.recurrenceDays.includes(dayOfWeek);
    }
    return true;
  }
  return true;
}

export function computeTaskStreak(task, logsByDateMap, referenceDateStr) {
  if (!task?.isRecurring) return 0;
  const target = task.targetCount || 1;
  const isCompletedOn = (dateStr) => {
    const log = logsByDateMap.get(dateStr);
    if (!log) return false;
    return log.status === 'done' || (log.completedCount ?? 0) >= target;
  };

  let cursor = isCompletedOn(referenceDateStr)
    ? referenceDateStr
    : addDaysUtc(referenceDateStr, -1);

  let streak = 0;
  for (let i = 0; i < 365; i += 1) {
    if (!isTaskScheduledForDate(task, cursor)) {
      cursor = addDaysUtc(cursor, -1);
      continue;
    }
    if (isCompletedOn(cursor)) {
      streak += 1;
      cursor = addDaysUtc(cursor, -1);
    } else {
      break;
    }
  }
  return streak;
}

/**
 * Escapes characters with special meaning in SQL LIKE patterns (%, _, \).
 */
function escapeLikeWildcards(text) {
  return text.replace(/[\\%_]/g, '\\$&');
}

const TASK_SELECT_FIELDS = `
      id,
      workspace_id AS "workspaceId",
      title,
      details,
      status,
      priority,
      to_char(due_date, 'YYYY-MM-DD') AS "dueDate",
      completed_at AS "completedAt",
      is_recurring AS "isRecurring",
      recurrence_rule AS "recurrenceRule",
      recurrence_days AS "recurrenceDays",
      target_count AS "targetCount",
      to_char(start_time, 'HH24:MI') AS "startTime",
      to_char(end_time, 'HH24:MI') AS "endTime",
      created_at AS "createdAt",
      updated_at AS "updatedAt"`;

/**
 * Creates a new task for the authenticated user.
 */
export async function createTask({
  userId,
  workspaceId = null,
  title,
  details = null,
  status = 'pending',
  priority = 'none',
  dueDate = null,
  isRecurring = false,
  recurrenceRule = null,
  recurrenceDays = null,
  targetCount = 1,
  startTime = null,
  endTime = null,
  pool = getPool(),
}) {
  const normalizedTitle = validateAndNormalizeTaskTitle(title);
  const normalizedDetails = validateAndNormalizeTaskDetails(details);
  const normalizedStatus = validateTaskStatus(status);
  const normalizedPriority = validateTaskPriority(priority);
  const normalizedDueDate = validateTaskDueDate(dueDate);
  const normalizedIsRecurring = Boolean(isRecurring);
  const normalizedRecurrenceRule = normalizedIsRecurring
    ? (validateRecurrenceRule(recurrenceRule) || 'daily')
    : null;
  const normalizedRecurrenceDays = normalizedIsRecurring
    ? validateRecurrenceDays(recurrenceDays)
    : null;
  const normalizedTargetCount = validateTargetCount(targetCount);
  const normalizedStartTime = validateTimeSlot(startTime);
  const normalizedEndTime = validateTimeSlot(endTime);
  const completedAt = normalizedStatus === 'completed' ? new Date().toISOString() : null;

  const query = `
    INSERT INTO tasks (
      user_id, workspace_id, title, details, status, priority, due_date, completed_at,
      is_recurring, recurrence_rule, recurrence_days, target_count, start_time, end_time
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
    RETURNING ${TASK_SELECT_FIELDS};
  `;

  const values = [
    userId,
    workspaceId || null,
    normalizedTitle,
    normalizedDetails,
    normalizedStatus,
    normalizedPriority,
    normalizedDueDate,
    completedAt,
    normalizedIsRecurring,
    normalizedRecurrenceRule,
    normalizedRecurrenceDays,
    normalizedTargetCount,
    normalizedStartTime,
    normalizedEndTime,
  ];

  const result = await pool.query(query, values);
  return result.rows[0];
}

/**
 * Lists active tasks for a user with status/priority filtering, search, and pagination.
 */
export async function findTasksByUserId({
  userId,
  workspaceId = null,
  status,
  priority,
  q = '',
  limit = 20,
  offset = 0,
  pool = getPool(),
}) {
  const conditions = ['user_id = $1', 'deleted_at IS NULL'];
  const values = [userId];

  if (workspaceId) {
    values.push(workspaceId);
    conditions.push(`workspace_id = $${values.length}`);
  }

  if (status && TASK_LIMITS.ALLOWED_STATUSES.includes(status.toLowerCase())) {
    values.push(status.toLowerCase());
    conditions.push(`status = $${values.length}`);
  }

  if (priority && TASK_LIMITS.ALLOWED_PRIORITIES.includes(priority.toLowerCase())) {
    values.push(priority.toLowerCase());
    conditions.push(`priority = $${values.length}`);
  }

  if (typeof q === 'string' && q.trim().length > 0) {
    const escaped = escapeLikeWildcards(q.trim());
    values.push(`%${escaped}%`);
    const idx = values.length;
    conditions.push(`(title ILIKE $${idx} ESCAPE '\\' OR details ILIKE $${idx} ESCAPE '\\')`);
  }

  const whereClause = conditions.join(' AND ');

  const countQuery = `SELECT count(*)::int AS total FROM tasks WHERE ${whereClause};`;
  const countResult = await pool.query(countQuery, values);
  const total = countResult.rows[0].total;

  const selectValues = [...values, limit + 1, offset];
  const limitParamIdx = selectValues.length - 1;
  const offsetParamIdx = selectValues.length;

  const selectQuery = `
    SELECT ${TASK_SELECT_FIELDS}
    FROM tasks
    WHERE ${whereClause}
    ORDER BY
      CASE WHEN status = 'pending' THEN 0 ELSE 1 END,
      due_date ASC NULLS LAST,
      CASE priority
        WHEN 'high' THEN 1
        WHEN 'medium' THEN 2
        WHEN 'low' THEN 3
        ELSE 4
      END,
      updated_at DESC,
      id ASC
    LIMIT $${limitParamIdx} OFFSET $${offsetParamIdx};
  `;

  const result = await pool.query(selectQuery, selectValues);
  const hasMore = result.rows.length > limit;
  const rawItems = hasMore ? result.rows.slice(0, limit) : result.rows;

  return {
    tasks: rawItems,
    items: rawItems,
    rawItems,
    total,
    limit,
    offset,
    hasMore,
  };
}

/**
 * Finds an owned, active task by id, user_id, and optional workspaceId.
 */
export async function findTaskByIdAndUserId({ id, userId, workspaceId = null, pool = getPool() }) {
  const conditions = ['id = $1', 'user_id = $2', 'deleted_at IS NULL'];
  const values = [id, userId];
  if (workspaceId) {
    values.push(workspaceId);
    conditions.push(`workspace_id = $${values.length}`);
  }

  const query = `
    SELECT ${TASK_SELECT_FIELDS}
    FROM tasks
    WHERE ${conditions.join(' AND ')};
  `;

  const result = await pool.query(query, values);
  return result.rows[0] || null;
}

/**
 * Updates an owned, active task.
 */
export async function updateTask({
  id,
  userId,
  workspaceId = null,
  title,
  details,
  status,
  priority,
  dueDate,
  isRecurring,
  recurrenceRule,
  recurrenceDays,
  targetCount,
  startTime,
  endTime,
  pool = getPool(),
}) {
  const existing = await findTaskByIdAndUserId({ id, userId, workspaceId, pool });
  if (!existing) {
    return { notFound: true };
  }

  const finalTitle = title !== undefined ? validateAndNormalizeTaskTitle(title) : existing.title;
  const finalDetails = details !== undefined ? validateAndNormalizeTaskDetails(details) : existing.details;
  const finalPriority = priority !== undefined ? validateTaskPriority(priority) : existing.priority;
  const finalDueDate = dueDate !== undefined ? validateTaskDueDate(dueDate) : existing.dueDate;
  const finalIsRecurring = isRecurring !== undefined ? Boolean(isRecurring) : Boolean(existing.isRecurring);
  const finalRecurrenceRule = finalIsRecurring
    ? (recurrenceRule !== undefined ? (validateRecurrenceRule(recurrenceRule) || 'daily') : (existing.recurrenceRule || 'daily'))
    : null;
  const finalRecurrenceDays = finalIsRecurring
    ? (recurrenceDays !== undefined ? validateRecurrenceDays(recurrenceDays) : (existing.recurrenceDays || null))
    : null;
  const finalTargetCount = targetCount !== undefined ? validateTargetCount(targetCount) : (existing.targetCount || 1);
  const finalStartTime = startTime !== undefined ? validateTimeSlot(startTime) : (existing.startTime || null);
  const finalEndTime = endTime !== undefined ? validateTimeSlot(endTime) : (existing.endTime || null);

  let finalStatus = existing.status;
  let finalCompletedAt = existing.completedAt;

  if (status !== undefined) {
    finalStatus = validateTaskStatus(status);
    if (finalStatus === 'completed' && existing.status !== 'completed') {
      finalCompletedAt = new Date().toISOString();
    } else if (finalStatus === 'pending' && existing.status !== 'pending') {
      finalCompletedAt = null;
    }
  }

  const conditions = ['id = $13', 'user_id = $14', 'deleted_at IS NULL'];
  const values = [
    finalTitle,
    finalDetails,
    finalStatus,
    finalPriority,
    finalDueDate,
    finalCompletedAt,
    finalIsRecurring,
    finalRecurrenceRule,
    finalRecurrenceDays,
    finalTargetCount,
    finalStartTime,
    finalEndTime,
    id,
    userId,
  ];

  if (workspaceId) {
    values.push(workspaceId);
    conditions.push(`workspace_id = $${values.length}`);
  }

  const updateQuery = `
    UPDATE tasks
    SET
      title = $1,
      details = $2,
      status = $3,
      priority = $4,
      due_date = $5,
      completed_at = $6,
      is_recurring = $7,
      recurrence_rule = $8,
      recurrence_days = $9,
      target_count = $10,
      start_time = $11,
      end_time = $12,
      updated_at = now()
    WHERE ${conditions.join(' AND ')}
    RETURNING ${TASK_SELECT_FIELDS};
  `;

  const result = await pool.query(updateQuery, values);
  if (result.rowCount === 1) {
    return { task: result.rows[0] };
  }

  return { notFound: true };
}

/**
 * Sets task status to completed or pending (convenience method).
 */
export async function setTaskStatus({ id, userId, workspaceId = null, status, pool = getPool() }) {
  const normalizedStatus = validateTaskStatus(status);
  const completedAtExpr = normalizedStatus === 'completed' ? 'now()' : 'NULL';

  const conditions = ['id = $2', 'user_id = $3', 'deleted_at IS NULL'];
  const values = [normalizedStatus, id, userId];

  if (workspaceId) {
    values.push(workspaceId);
    conditions.push(`workspace_id = $${values.length}`);
  }

  const query = `
    UPDATE tasks
    SET
      status = $1,
      completed_at = ${completedAtExpr},
      updated_at = now()
    WHERE ${conditions.join(' AND ')}
    RETURNING ${TASK_SELECT_FIELDS};
  `;

  const result = await pool.query(query, values);
  if (result.rowCount === 1) {
    return { task: result.rows[0] };
  }

  return { notFound: true };
}

/**
 * Soft deletes an owned task. Never physically deletes task rows.
 */
export async function softDeleteTask({ id, userId, workspaceId = null, pool = getPool() }) {
  const conditions = ['id = $1', 'user_id = $2', 'deleted_at IS NULL'];
  const values = [id, userId];

  if (workspaceId) {
    values.push(workspaceId);
    conditions.push(`workspace_id = $${values.length}`);
  }

  const query = `
    UPDATE tasks
    SET
      deleted_at = now(),
      updated_at = now()
    WHERE ${conditions.join(' AND ')}
    RETURNING id;
  `;

  const result = await pool.query(query, values);
  if (result.rowCount === 1) {
    return { success: true, deleted: true };
  }

  return { notFound: true };
}

/**
 * Returns today's scheduled recurring habits (with task_logs entry & streak)
 * alongside one-off tasks due today or overdue.
 */
export async function findTodayTasksAndHabits({
  userId,
  workspaceId,
  date = getTodayUtcString(),
  pool = getPool(),
}) {
  const validDate = validateTaskDueDate(date) || getTodayUtcString();
  const conditions = ['user_id = $1', 'deleted_at IS NULL'];
  const values = [userId];

  if (workspaceId) {
    values.push(workspaceId);
    conditions.push(`workspace_id = $${values.length}`);
  }

  const recurringQuery = `
    SELECT ${TASK_SELECT_FIELDS}
    FROM tasks
    WHERE ${conditions.join(' AND ')} AND is_recurring = true
    ORDER BY start_time ASC NULLS LAST, created_at ASC, id ASC;
  `;
  const recurringRes = await pool.query(recurringQuery, values);
  const scheduledHabits = recurringRes.rows.filter((t) => isTaskScheduledForDate(t, validDate));

  const habitIds = scheduledHabits.map((h) => h.id);
  const logsByTask = new Map();

  if (habitIds.length > 0) {
    const logConditions = ['user_id = $1', 'task_id = ANY($2::uuid[])', 'log_date <= $3::date'];
    const logValues = [userId, habitIds, validDate];
    if (workspaceId) {
      logValues.push(workspaceId);
      logConditions.push(`workspace_id = $${logValues.length}`);
    }
    const logsQuery = `
      SELECT
        id,
        task_id AS "taskId",
        to_char(log_date, 'YYYY-MM-DD') AS "logDate",
        completed_count AS "completedCount",
        status,
        updated_at AS "updatedAt"
      FROM task_logs
      WHERE ${logConditions.join(' AND ')}
      ORDER BY log_date DESC;
    `;
    const logsRes = await pool.query(logsQuery, logValues);
    for (const row of logsRes.rows) {
      if (!logsByTask.has(row.taskId)) logsByTask.set(row.taskId, new Map());
      logsByTask.get(row.taskId).set(row.logDate, row);
    }
  }

  const habits = scheduledHabits.map((habit) => {
    const map = logsByTask.get(habit.id) || new Map();
    const todayLog = map.get(validDate) || null;
    const completedCount = todayLog?.completedCount ?? 0;
    const logStatus = todayLog?.status ?? 'pending';
    const isDoneToday = logStatus === 'done' || completedCount >= (habit.targetCount || 1);
    const streak = computeTaskStreak(habit, map, validDate);

    return {
      ...habit,
      todayLog: todayLog || {
        taskId: habit.id,
        logDate: validDate,
        completedCount: 0,
        status: 'pending',
      },
      completedCount,
      todayStatus: logStatus,
      isDoneToday,
      streak,
    };
  });

  const oneOffValues = [...values, validDate];
  const dateIdx = oneOffValues.length;
  const oneOffQuery = `
    SELECT ${TASK_SELECT_FIELDS}
    FROM tasks
    WHERE ${conditions.join(' AND ')}
      AND is_recurring = false
      AND (
        (status = 'pending' AND due_date IS NOT NULL AND due_date <= $${dateIdx}::date)
        OR (due_date = $${dateIdx}::date)
      )
    ORDER BY
      CASE WHEN status = 'pending' THEN 0 ELSE 1 END,
      due_date ASC NULLS LAST,
      updated_at DESC,
      id ASC;
  `;
  const oneOffRes = await pool.query(oneOffQuery, oneOffValues);
  const oneOffTasks = oneOffRes.rows;

  const habitsDone = habits.filter((h) => h.isDoneToday).length;
  const oneOffDone = oneOffTasks.filter((t) => t.status === 'completed').length;

  return {
    date: validDate,
    habits,
    oneOffTasks,
    summary: {
      habitsTotal: habits.length,
      habitsDone,
      oneOffTotal: oneOffTasks.length,
      oneOffDone,
    },
  };
}

/**
 * Upserts a daily completion entry in task_logs without overwriting past days.
 */
export async function upsertTaskLog({
  taskId,
  userId,
  workspaceId,
  date = getTodayUtcString(),
  completedCount,
  status,
  pool = getPool(),
}) {
  const validDate = validateTaskDueDate(date) || getTodayUtcString();
  const task = await findTaskByIdAndUserId({ id: taskId, userId, workspaceId, pool });
  if (!task) {
    return { notFound: true };
  }

  const targetCount = task.targetCount || 1;
  let finalStatus = status !== undefined ? validateLogStatus(status) : undefined;
  let finalCount;

  if (completedCount !== undefined) {
    if (!Number.isInteger(completedCount) || completedCount < 0 || completedCount > 1000) {
      const err = new Error('completedCount must be a non-negative integer.');
      err.status = 400;
      throw err;
    }
    finalCount = completedCount;
    if (!finalStatus) {
      finalStatus = finalCount >= targetCount ? 'done' : 'pending';
    }
  } else {
    finalStatus = finalStatus || 'done';
    finalCount = finalStatus === 'done' ? targetCount : 0;
  }

  const effectiveWorkspaceId = workspaceId || task.workspaceId;
  if (!effectiveWorkspaceId) {
    const err = new Error('Unable to resolve workspace for task log.');
    err.status = 400;
    throw err;
  }

  const upsertQuery = `
    INSERT INTO task_logs (task_id, user_id, workspace_id, log_date, completed_count, status)
    VALUES ($1, $2, $3, $4::date, $5, $6)
    ON CONFLICT (task_id, log_date)
    DO UPDATE SET
      completed_count = EXCLUDED.completed_count,
      status = EXCLUDED.status,
      updated_at = now()
    RETURNING
      id,
      task_id AS "taskId",
      workspace_id AS "workspaceId",
      to_char(log_date, 'YYYY-MM-DD') AS "logDate",
      completed_count AS "completedCount",
      status,
      created_at AS "createdAt",
      updated_at AS "updatedAt";
  `;

  const result = await pool.query(upsertQuery, [
    taskId,
    userId,
    effectiveWorkspaceId,
    validDate,
    finalCount,
    finalStatus,
  ]);

  return { log: result.rows[0], task };
}
