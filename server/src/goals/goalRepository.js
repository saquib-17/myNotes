import { getPool } from '../db/pool.js';

export const GOAL_LIMITS = {
  MAX_TITLE_LENGTH: 200,
  MAX_DESCRIPTION_LENGTH: 2000,
  MAX_UNIT_LENGTH: 40,
  MAX_COLOR_LENGTH: 20,
  MAX_TARGET_VALUE: 100000,
  ALLOWED_PERIOD_TYPES: ['month', 'week', 'quarter', 'custom'],
  ALLOWED_STATUSES: ['active', 'completed', 'archived'],
};

function formatDateOnly(val) {
  if (!val) return null;
  if (typeof val === 'string') return val.slice(0, 10);
  if (val instanceof Date && !isNaN(val.getTime())) return val.toISOString().slice(0, 10);
  return null;
}

export function validateGoalTitle(title) {
  if (typeof title !== 'string') {
    const err = new Error('Goal title must be a string.');
    err.status = 400;
    throw err;
  }
  const trimmed = title.trim();
  if (!trimmed) {
    const err = new Error('Goal title cannot be empty.');
    err.status = 400;
    throw err;
  }
  if (trimmed.length > GOAL_LIMITS.MAX_TITLE_LENGTH) {
    const err = new Error(`Goal title cannot exceed ${GOAL_LIMITS.MAX_TITLE_LENGTH} characters.`);
    err.status = 400;
    throw err;
  }
  return trimmed;
}

export function validateGoalDescription(description) {
  if (description === undefined || description === null) return null;
  if (typeof description !== 'string') {
    const err = new Error('Goal description must be a string.');
    err.status = 400;
    throw err;
  }
  const trimmed = description.trim();
  if (!trimmed) return null;
  if (trimmed.length > GOAL_LIMITS.MAX_DESCRIPTION_LENGTH) {
    const err = new Error(`Goal description cannot exceed ${GOAL_LIMITS.MAX_DESCRIPTION_LENGTH} characters.`);
    err.status = 400;
    throw err;
  }
  return trimmed;
}

export function validateGoalDate(dateStr, fieldName = 'date') {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const err = new Error(`Field "${fieldName}" must be in YYYY-MM-DD format.`);
    err.status = 400;
    throw err;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    const err = new Error(`Field "${fieldName}" must be a valid calendar date.`);
    err.status = 400;
    throw err;
  }
  return dateStr;
}

export function validateGoalPeriodType(periodType) {
  if (periodType === undefined || periodType === null) return 'month';
  if (typeof periodType !== 'string' || !GOAL_LIMITS.ALLOWED_PERIOD_TYPES.includes(periodType.toLowerCase())) {
    const err = new Error(`periodType must be one of: ${GOAL_LIMITS.ALLOWED_PERIOD_TYPES.join(', ')}.`);
    err.status = 400;
    throw err;
  }
  return periodType.toLowerCase();
}

export function validateGoalStatus(status) {
  if (status === undefined || status === null) return 'active';
  if (typeof status !== 'string' || !GOAL_LIMITS.ALLOWED_STATUSES.includes(status.toLowerCase())) {
    const err = new Error(`status must be one of: ${GOAL_LIMITS.ALLOWED_STATUSES.join(', ')}.`);
    err.status = 400;
    throw err;
  }
  return status.toLowerCase();
}

export function validateTargetValue(val) {
  if (val === undefined || val === null) return 1;
  if (!Number.isInteger(val) || val < 1 || val > GOAL_LIMITS.MAX_TARGET_VALUE) {
    const err = new Error(`targetValue must be an integer between 1 and ${GOAL_LIMITS.MAX_TARGET_VALUE}.`);
    err.status = 400;
    throw err;
  }
  return val;
}

export function validateCurrentValue(val) {
  if (val === undefined || val === null) return 0;
  if (!Number.isInteger(val) || val < 0 || val > GOAL_LIMITS.MAX_TARGET_VALUE) {
    const err = new Error(`currentValue must be an integer between 0 and ${GOAL_LIMITS.MAX_TARGET_VALUE}.`);
    err.status = 400;
    throw err;
  }
  return val;
}

export function validateOptionalText(val, maxLen, fieldName) {
  if (val === undefined || val === null) return null;
  if (typeof val !== 'string') {
    const err = new Error(`Field "${fieldName}" must be a string.`);
    err.status = 400;
    throw err;
  }
  const trimmed = val.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLen) {
    const err = new Error(`Field "${fieldName}" cannot exceed ${maxLen} characters.`);
    err.status = 400;
    throw err;
  }
  return trimmed;
}

function mapGoalRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    title: row.title,
    description: row.description,
    periodType: row.period_type,
    periodStart: formatDateOnly(row.period_start),
    periodEnd: formatDateOnly(row.period_end),
    targetValue: row.target_value,
    currentValue: row.current_value,
    unit: row.unit,
    status: row.status,
    color: row.color,
    createdAt: row.created_at ? row.created_at.toISOString() : null,
    updatedAt: row.updated_at ? row.updated_at.toISOString() : null,
  };
}

export async function findGoalsByUserId({
  userId,
  workspaceId,
  month,
  status,
  pool = getPool(),
}) {
  const conditions = ['user_id = $1', 'workspace_id = $2'];
  const values = [userId, workspaceId];

  if (month) {
    if (typeof month !== 'string' || !/^\d{4}-\d{2}$/.test(month)) {
      const err = new Error('Query parameter "month" must be in YYYY-MM format.');
      err.status = 400;
      throw err;
    }
    const [y, m] = month.split('-').map(Number);
    if (m < 1 || m > 12) {
      const err = new Error('Query parameter "month" has an invalid month.');
      err.status = 400;
      throw err;
    }
    const monthStart = `${month}-01`;
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const monthEnd = `${month}-${String(lastDay).padStart(2, '0')}`;
    values.push(monthEnd, monthStart);
    conditions.push(`period_start <= $${values.length - 1}::date AND period_end >= $${values.length}::date`);
  }

  if (status) {
    const validStatus = validateGoalStatus(status);
    values.push(validStatus);
    conditions.push(`status = $${values.length}`);
  }

  const query = `
    SELECT *
    FROM goals
    WHERE ${conditions.join(' AND ')}
    ORDER BY
      CASE status WHEN 'active' THEN 0 WHEN 'completed' THEN 1 ELSE 2 END,
      period_start ASC,
      created_at ASC,
      id ASC;
  `;

  const result = await pool.query(query, values);
  const goals = result.rows.map(mapGoalRow);
  return { goals, total: goals.length };
}

export async function findGoalByIdAndUserId({ id, userId, workspaceId, pool = getPool() }) {
  const result = await pool.query(
    `SELECT * FROM goals WHERE id = $1 AND user_id = $2 AND workspace_id = $3;`,
    [id, userId, workspaceId]
  );
  return mapGoalRow(result.rows[0]);
}

export async function createGoal({
  userId,
  workspaceId,
  title,
  description = null,
  periodType = 'month',
  periodStart,
  periodEnd,
  targetValue = 1,
  currentValue = 0,
  unit = null,
  status = 'active',
  color = null,
  pool = getPool(),
}) {
  const validTitle = validateGoalTitle(title);
  const validDesc = validateGoalDescription(description);
  const validPeriodType = validateGoalPeriodType(periodType);
  const validStart = validateGoalDate(periodStart, 'periodStart');
  const validEnd = validateGoalDate(periodEnd, 'periodEnd');
  if (validEnd < validStart) {
    const err = new Error('periodEnd must be on or after periodStart.');
    err.status = 400;
    throw err;
  }
  const validTarget = validateTargetValue(targetValue);
  const validCurrent = validateCurrentValue(currentValue);
  const validUnit = validateOptionalText(unit, GOAL_LIMITS.MAX_UNIT_LENGTH, 'unit');
  const validColor = validateOptionalText(color, GOAL_LIMITS.MAX_COLOR_LENGTH, 'color');
  const validStatus = status !== undefined ? validateGoalStatus(status) : (validCurrent >= validTarget ? 'completed' : 'active');

  const result = await pool.query(
    `
    INSERT INTO goals (
      user_id, workspace_id, title, description, period_type,
      period_start, period_end, target_value, current_value, unit, status, color
    )
    VALUES ($1, $2, $3, $4, $5, $6::date, $7::date, $8, $9, $10, $11, $12)
    RETURNING *;
    `,
    [
      userId,
      workspaceId,
      validTitle,
      validDesc,
      validPeriodType,
      validStart,
      validEnd,
      validTarget,
      validCurrent,
      validUnit,
      validStatus,
      validColor,
    ]
  );

  return mapGoalRow(result.rows[0]);
}

export async function updateGoal({
  id,
  userId,
  workspaceId,
  title,
  description,
  periodType,
  periodStart,
  periodEnd,
  targetValue,
  currentValue,
  unit,
  status,
  color,
  pool = getPool(),
}) {
  const existing = await findGoalByIdAndUserId({ id, userId, workspaceId, pool });
  if (!existing) return null;

  const finalTitle = title !== undefined ? validateGoalTitle(title) : existing.title;
  const finalDesc = description !== undefined ? validateGoalDescription(description) : existing.description;
  const finalPeriodType = periodType !== undefined ? validateGoalPeriodType(periodType) : existing.periodType;
  const finalStart = periodStart !== undefined ? validateGoalDate(periodStart, 'periodStart') : existing.periodStart;
  const finalEnd = periodEnd !== undefined ? validateGoalDate(periodEnd, 'periodEnd') : existing.periodEnd;
  if (finalEnd < finalStart) {
    const err = new Error('periodEnd must be on or after periodStart.');
    err.status = 400;
    throw err;
  }
  const finalTarget = targetValue !== undefined ? validateTargetValue(targetValue) : existing.targetValue;
  const finalCurrent = currentValue !== undefined ? validateCurrentValue(currentValue) : existing.currentValue;
  const finalUnit = unit !== undefined ? validateOptionalText(unit, GOAL_LIMITS.MAX_UNIT_LENGTH, 'unit') : existing.unit;
  const finalColor = color !== undefined ? validateOptionalText(color, GOAL_LIMITS.MAX_COLOR_LENGTH, 'color') : existing.color;
  let finalStatus = status !== undefined ? validateGoalStatus(status) : existing.status;

  if (status === undefined) {
    if (finalCurrent >= finalTarget && existing.status === 'active') {
      finalStatus = 'completed';
    } else if (finalCurrent < finalTarget && existing.status === 'completed') {
      finalStatus = 'active';
    }
  }

  const result = await pool.query(
    `
    UPDATE goals
    SET
      title = $4,
      description = $5,
      period_type = $6,
      period_start = $7::date,
      period_end = $8::date,
      target_value = $9,
      current_value = $10,
      unit = $11,
      status = $12,
      color = $13,
      updated_at = now()
    WHERE id = $1 AND user_id = $2 AND workspace_id = $3
    RETURNING *;
    `,
    [
      id,
      userId,
      workspaceId,
      finalTitle,
      finalDesc,
      finalPeriodType,
      finalStart,
      finalEnd,
      finalTarget,
      finalCurrent,
      finalUnit,
      finalStatus,
      finalColor,
    ]
  );

  return mapGoalRow(result.rows[0]);
}

export async function incrementGoal({ id, userId, workspaceId, delta = 1, pool = getPool() }) {
  if (!Number.isInteger(delta) || delta < -1000 || delta > 1000) {
    const err = new Error('delta must be an integer between -1000 and 1000.');
    err.status = 400;
    throw err;
  }

  const existing = await findGoalByIdAndUserId({ id, userId, workspaceId, pool });
  if (!existing) return null;

  const nextValue = Math.max(0, existing.currentValue + delta);
  let nextStatus = existing.status;
  if (nextValue >= existing.targetValue && existing.status === 'active') {
    nextStatus = 'completed';
  } else if (nextValue < existing.targetValue && existing.status === 'completed') {
    nextStatus = 'active';
  }

  const result = await pool.query(
    `
    UPDATE goals
    SET
      current_value = $4,
      status = $5,
      updated_at = now()
    WHERE id = $1 AND user_id = $2 AND workspace_id = $3
    RETURNING *;
    `,
    [id, userId, workspaceId, nextValue, nextStatus]
  );

  return mapGoalRow(result.rows[0]);
}

export async function deleteGoal({ id, userId, workspaceId, pool = getPool() }) {
  const result = await pool.query(
    `DELETE FROM goals WHERE id = $1 AND user_id = $2 AND workspace_id = $3 RETURNING id;`,
    [id, userId, workspaceId]
  );
  return (result.rowCount ?? 0) > 0;
}
