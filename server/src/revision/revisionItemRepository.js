import { getPool } from '../db/pool.js';

export const REVISION_ITEM_LIMITS = {
  MAX_TITLE_LENGTH: 200,
  MAX_DETAILS_LENGTH: 5000,
  MAX_SUBJECT_LENGTH: 80,
  MAX_SOURCE_URL_LENGTH: 2048,
  MAX_INTERVAL_DAYS: 365,
  ALLOWED_STATUSES: ['pending', 'revised'],
};

/**
 * Escapes characters that carry special meaning inside SQL LIKE/ILIKE patterns.
 */
function escapeLikeWildcards(str) {
  return str.replace(/([%_\\])/g, '\\$1');
}

/**
 * Validates and normalizes revision item title.
 */
export function validateAndNormalizeTitle(title) {
  if (typeof title !== 'string') {
    const err = new Error('Field "title" must be a string.');
    err.status = 400;
    throw err;
  }
  const trimmed = title.trim();
  if (trimmed.length === 0) {
    const err = new Error('Revision item title cannot be empty.');
    err.status = 400;
    throw err;
  }
  if (trimmed.length > REVISION_ITEM_LIMITS.MAX_TITLE_LENGTH) {
    const err = new Error(
      `Revision item title cannot exceed ${REVISION_ITEM_LIMITS.MAX_TITLE_LENGTH} characters.`
    );
    err.status = 400;
    throw err;
  }
  return trimmed;
}

/**
 * Validates and normalizes details.
 */
export function validateAndNormalizeDetails(details) {
  if (details === undefined || details === null) {
    return null;
  }
  if (typeof details !== 'string') {
    const err = new Error('Field "details" must be a string.');
    err.status = 400;
    throw err;
  }
  const trimmed = details.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.length > REVISION_ITEM_LIMITS.MAX_DETAILS_LENGTH) {
    const err = new Error(
      `Details cannot exceed ${REVISION_ITEM_LIMITS.MAX_DETAILS_LENGTH} characters.`
    );
    err.status = 400;
    throw err;
  }
  return trimmed;
}

/**
 * Validates and normalizes subject.
 */
export function validateAndNormalizeSubject(subject) {
  if (subject === undefined || subject === null) {
    return null;
  }
  if (typeof subject !== 'string') {
    const err = new Error('Field "subject" must be a string.');
    err.status = 400;
    throw err;
  }
  const trimmed = subject.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.length > REVISION_ITEM_LIMITS.MAX_SUBJECT_LENGTH) {
    const err = new Error(
      `Subject cannot exceed ${REVISION_ITEM_LIMITS.MAX_SUBJECT_LENGTH} characters.`
    );
    err.status = 400;
    throw err;
  }
  return trimmed;
}

/**
 * Validates status ('pending' or 'revised').
 */
export function validateRevisionStatus(status) {
  if (status === undefined || status === null) {
    return 'pending';
  }
  if (typeof status !== 'string') {
    const err = new Error('Field "status" must be a string.');
    err.status = 400;
    throw err;
  }
  const normalized = status.trim().toLowerCase();
  if (!REVISION_ITEM_LIMITS.ALLOWED_STATUSES.includes(normalized)) {
    const err = new Error(
      `Invalid status "${status}". Allowed: ${REVISION_ITEM_LIMITS.ALLOWED_STATUSES.join(', ')}.`
    );
    err.status = 400;
    throw err;
  }
  return normalized;
}

export function validateIntervalDays(intervalDays) {
  if (intervalDays === undefined || intervalDays === null) {
    return 3;
  }
  if (!Number.isInteger(intervalDays) || intervalDays < 1 || intervalDays > REVISION_ITEM_LIMITS.MAX_INTERVAL_DAYS) {
    const err = new Error(`Interval days must be an integer between 1 and ${REVISION_ITEM_LIMITS.MAX_INTERVAL_DAYS}.`);
    err.status = 400;
    throw err;
  }
  return intervalDays;
}

export function validateReviewDate(dateStr) {
  if (dateStr === undefined || dateStr === null || dateStr === '') {
    return null;
  }
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const err = new Error('Date must be in YYYY-MM-DD format.');
    err.status = 400;
    throw err;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (parsed.getUTCFullYear() !== y || parsed.getUTCMonth() !== m - 1 || parsed.getUTCDate() !== d) {
    const err = new Error('Date must be a valid calendar date.');
    err.status = 400;
    throw err;
  }
  return dateStr;
}

export function validateSourceUrl(sourceUrl) {
  if (sourceUrl === undefined || sourceUrl === null) {
    return null;
  }
  if (typeof sourceUrl !== 'string') {
    const err = new Error('Field "sourceUrl" must be a string.');
    err.status = 400;
    throw err;
  }
  const trimmed = sourceUrl.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.length > REVISION_ITEM_LIMITS.MAX_SOURCE_URL_LENGTH) {
    const err = new Error(`Source URL cannot exceed ${REVISION_ITEM_LIMITS.MAX_SOURCE_URL_LENGTH} characters.`);
    err.status = 400;
    throw err;
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    const err = new Error('Source URL must start with http:// or https://.');
    err.status = 400;
    throw err;
  }
  return trimmed;
}

export function getTodayUtcString() {
  return new Date().toISOString().slice(0, 10);
}

export function computeNextReviewDate(baseDateStr, intervalDays) {
  const validBase = validateReviewDate(baseDateStr) || getTodayUtcString();
  const validInterval = validateIntervalDays(intervalDays);
  const [y, m, d] = validBase.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + validInterval));
  return dt.toISOString().slice(0, 10);
}

function formatDateOnly(val) {
  if (!val) return null;
  if (typeof val === 'string') return val.slice(0, 10);
  if (val instanceof Date && !isNaN(val.getTime())) return val.toISOString().slice(0, 10);
  return null;
}

function mapRevisionItemRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    workspaceId: row.workspace_id || null,
    title: row.title,
    details: row.details,
    subject: row.subject,
    status: row.status,
    intervalDays: row.interval_days ?? 3,
    nextReviewAt: formatDateOnly(row.next_review_at),
    reviewCount: row.review_count ?? 0,
    lastReviewedAt: row.last_reviewed_at ? row.last_reviewed_at.toISOString() : null,
    sourceUrl: row.source_url || null,
    revisedAt: row.revised_at ? row.revised_at.toISOString() : null,
    createdAt: row.created_at ? row.created_at.toISOString() : null,
    updatedAt: row.updated_at ? row.updated_at.toISOString() : null,
  };
}

/**
 * Creates a new revision item.
 */
export async function createRevisionItem({
  userId,
  workspaceId = null,
  title,
  details = null,
  subject = null,
  status = 'pending',
  intervalDays = 3,
  nextReviewAt = undefined,
  sourceUrl = null,
  pool = getPool(),
}) {
  const normalizedTitle = validateAndNormalizeTitle(title);
  const normalizedDetails = validateAndNormalizeDetails(details);
  const normalizedSubject = validateAndNormalizeSubject(subject);
  const normalizedStatus = validateRevisionStatus(status);
  const normalizedIntervalDays = validateIntervalDays(intervalDays);
  const normalizedSourceUrl = validateSourceUrl(sourceUrl);
  const normalizedNextReviewAt = nextReviewAt !== undefined
    ? validateReviewDate(nextReviewAt)
    : (normalizedStatus === 'pending' ? computeNextReviewDate(getTodayUtcString(), normalizedIntervalDays) : null);
  const revisedAt = normalizedStatus === 'revised' ? new Date() : null;

  const query = `
    INSERT INTO revision_items (
      user_id,
      workspace_id,
      title,
      details,
      subject,
      status,
      revised_at,
      interval_days,
      next_review_at,
      source_url
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    RETURNING *;
  `;

  const values = [
    userId,
    workspaceId || null,
    normalizedTitle,
    normalizedDetails,
    normalizedSubject,
    normalizedStatus,
    revisedAt,
    normalizedIntervalDays,
    normalizedNextReviewAt,
    normalizedSourceUrl,
  ];

  const result = await pool.query(query, values);
  return mapRevisionItemRow(result.rows[0]);
}

/**
 * Lists active revision items owned by the user with filtering, search, and pagination.
 */
export async function findRevisionItemsByUserId({
  userId,
  workspaceId = null,
  status,
  subject,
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

  if (status && REVISION_ITEM_LIMITS.ALLOWED_STATUSES.includes(status.toLowerCase())) {
    values.push(status.toLowerCase());
    conditions.push(`status = $${values.length}`);
  }

  if (typeof subject === 'string' && subject.trim().length > 0) {
    values.push(subject.trim().toLowerCase());
    conditions.push(`LOWER(subject) = $${values.length}`);
  }

  if (typeof q === 'string' && q.trim().length > 0) {
    const escaped = escapeLikeWildcards(q.trim());
    values.push(`%${escaped}%`);
    const idx = values.length;
    conditions.push(
      `(title ILIKE $${idx} ESCAPE '\\' OR details ILIKE $${idx} ESCAPE '\\' OR subject ILIKE $${idx} ESCAPE '\\')`
    );
  }

  const whereClause = conditions.join(' AND ');

  const countQuery = `SELECT count(*)::int AS total FROM revision_items WHERE ${whereClause};`;
  const countResult = await pool.query(countQuery, values);
  const total = countResult.rows[0].total;

  const parsedLimit = Math.max(1, Math.min(100, parseInt(limit, 10) || 20));
  const parsedOffset = Math.max(0, parseInt(offset, 10) || 0);

  const selectValues = [...values, parsedLimit + 1, parsedOffset];
  const limitParamIdx = selectValues.length - 1;
  const offsetParamIdx = selectValues.length;

  const selectQuery = `
    SELECT
      id,
      workspace_id,
      title,
      details,
      subject,
      status,
      interval_days,
      next_review_at,
      review_count,
      last_reviewed_at,
      source_url,
      revised_at,
      created_at,
      updated_at
    FROM revision_items
    WHERE ${whereClause}
    ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END ASC, updated_at DESC, id ASC
    LIMIT $${limitParamIdx} OFFSET $${offsetParamIdx};
  `;

  const result = await pool.query(selectQuery, selectValues);
  const hasMore = result.rows.length > parsedLimit;
  const rawItems = (hasMore ? result.rows.slice(0, parsedLimit) : result.rows).map(mapRevisionItemRow);

  return {
    revisionItems: rawItems,
    items: rawItems,
    rawItems,
    total,
    limit: parsedLimit,
    offset: parsedOffset,
    hasMore,
  };
}

/**
 * Retrieves a single active revision item by ID.
 */
export async function findRevisionItemByIdAndUserId({ id, userId, workspaceId = null, pool = getPool() }) {
  const conditions = ['id = $1', 'user_id = $2', 'deleted_at IS NULL'];
  const values = [id, userId];
  if (workspaceId) {
    values.push(workspaceId);
    conditions.push(`workspace_id = $${values.length}`);
  }

  const query = `
    SELECT
      id,
      workspace_id,
      title,
      details,
      subject,
      status,
      interval_days,
      next_review_at,
      review_count,
      last_reviewed_at,
      source_url,
      revised_at,
      created_at,
      updated_at
    FROM revision_items
    WHERE ${conditions.join(' AND ')};
  `;
  const result = await pool.query(query, values);
  if (result.rows.length === 0) {
    return null;
  }
  return mapRevisionItemRow(result.rows[0]);
}

/**
 * Updates an existing revision item.
 */
export async function updateRevisionItem({
  id,
  userId,
  workspaceId = null,
  title,
  details,
  subject,
  status,
  intervalDays,
  nextReviewAt,
  sourceUrl,
  pool = getPool(),
}) {
  const current = await findRevisionItemByIdAndUserId({ id, userId, workspaceId, pool });
  if (!current) {
    return null;
  }

  const setClauses = [];
  const values = [id, userId];

  if (title !== undefined) {
    const normalizedTitle = validateAndNormalizeTitle(title);
    values.push(normalizedTitle);
    setClauses.push(`title = $${values.length}`);
  }

  if (details !== undefined) {
    const normalizedDetails = validateAndNormalizeDetails(details);
    values.push(normalizedDetails);
    setClauses.push(`details = $${values.length}`);
  }

  if (subject !== undefined) {
    const normalizedSubject = validateAndNormalizeSubject(subject);
    values.push(normalizedSubject);
    setClauses.push(`subject = $${values.length}`);
  }

  if (intervalDays !== undefined) {
    const normalizedInterval = validateIntervalDays(intervalDays);
    values.push(normalizedInterval);
    setClauses.push(`interval_days = $${values.length}`);
  }

  if (nextReviewAt !== undefined) {
    const normalizedNext = validateReviewDate(nextReviewAt);
    values.push(normalizedNext);
    setClauses.push(`next_review_at = $${values.length}`);
  }

  if (sourceUrl !== undefined) {
    const normalizedUrl = validateSourceUrl(sourceUrl);
    values.push(normalizedUrl);
    setClauses.push(`source_url = $${values.length}`);
  }

  if (status !== undefined) {
    const normalizedStatus = validateRevisionStatus(status);
    values.push(normalizedStatus);
    setClauses.push(`status = $${values.length}`);

    if (normalizedStatus === 'revised' && current.status !== 'revised') {
      setClauses.push(`revised_at = now()`);
    } else if (normalizedStatus === 'pending' && current.status !== 'pending') {
      setClauses.push(`revised_at = NULL`);
    }
  }

  if (setClauses.length === 0) {
    return current;
  }

  setClauses.push('updated_at = now()');

  const conditions = ['id = $1', 'user_id = $2', 'deleted_at IS NULL'];
  if (workspaceId) {
    values.push(workspaceId);
    conditions.push(`workspace_id = $${values.length}`);
  }

  const query = `
    UPDATE revision_items
    SET ${setClauses.join(', ')}
    WHERE ${conditions.join(' AND ')}
    RETURNING *;
  `;

  const result = await pool.query(query, values);
  if (result.rows.length === 0) {
    return null;
  }
  return mapRevisionItemRow(result.rows[0]);
}

/**
 * Sets revision item status directly ('pending' or 'revised').
 */
export async function setRevisionItemStatus({ id, userId, workspaceId = null, status, pool = getPool() }) {
  const normalizedStatus = validateRevisionStatus(status);
  const revisedAtClause = normalizedStatus === 'revised' ? 'revised_at = now()' : 'revised_at = NULL';

  const conditions = ['id = $1', 'user_id = $2', 'deleted_at IS NULL'];
  const values = [id, userId, normalizedStatus];
  if (workspaceId) {
    values.push(workspaceId);
    conditions.push(`workspace_id = $${values.length}`);
  }

  const query = `
    UPDATE revision_items
    SET status = $3, ${revisedAtClause}, updated_at = now()
    WHERE ${conditions.join(' AND ')}
    RETURNING *;
  `;

  const result = await pool.query(query, values);
  if (result.rows.length === 0) {
    return null;
  }
  return mapRevisionItemRow(result.rows[0]);
}

/**
 * Soft deletes a revision item.
 */
export async function softDeleteRevisionItem({ id, userId, workspaceId = null, pool = getPool() }) {
  const conditions = ['id = $1', 'user_id = $2', 'deleted_at IS NULL'];
  const values = [id, userId];
  if (workspaceId) {
    values.push(workspaceId);
    conditions.push(`workspace_id = $${values.length}`);
  }

  const query = `
    UPDATE revision_items
    SET deleted_at = now(), updated_at = now()
    WHERE ${conditions.join(' AND ')}
    RETURNING id;
  `;
  const result = await pool.query(query, values);
  return (result.rowCount ?? 0) > 0;
}

/**
 * Lists due revision items (next_review_at <= date or null) that are not mastered ('revised').
 */
export async function findDueRevisionItems({
  userId,
  workspaceId = null,
  date = getTodayUtcString(),
  limit = 50,
  pool = getPool(),
}) {
  const validDate = validateReviewDate(date) || getTodayUtcString();
  const conditions = [
    'user_id = $1',
    'deleted_at IS NULL',
    "status != 'revised'",
  ];
  const values = [userId];

  if (workspaceId) {
    values.push(workspaceId);
    conditions.push(`workspace_id = $${values.length}`);
  }

  values.push(validDate);
  const dateIdx = values.length;
  conditions.push(`(next_review_at IS NULL OR next_review_at <= $${dateIdx}::date)`);

  const parsedLimit = Math.max(1, Math.min(100, parseInt(limit, 10) || 50));
  values.push(parsedLimit);
  const limitIdx = values.length;

  const query = `
    SELECT
      id,
      workspace_id,
      title,
      details,
      subject,
      status,
      interval_days,
      next_review_at,
      review_count,
      last_reviewed_at,
      source_url,
      revised_at,
      created_at,
      updated_at
    FROM revision_items
    WHERE ${conditions.join(' AND ')}
    ORDER BY next_review_at ASC NULLS FIRST, created_at ASC, id ASC
    LIMIT $${limitIdx};
  `;

  const result = await pool.query(query, values);
  const items = result.rows.map(mapRevisionItemRow);

  return {
    date: validDate,
    items,
    total: items.length,
  };
}

/**
 * Records a spaced-repetition review for an item: increments review_count,
 * updates last_reviewed_at, and either marks mastered or schedules next_review_at.
 */
export async function reviewRevisionItem({
  id,
  userId,
  workspaceId = null,
  nextIntervalDays,
  mastered = false,
  date = getTodayUtcString(),
  pool = getPool(),
}) {
  const current = await findRevisionItemByIdAndUserId({ id, userId, workspaceId, pool });
  if (!current) {
    return null;
  }

  const validDate = validateReviewDate(date) || getTodayUtcString();
  const isMastered = Boolean(mastered);

  const conditions = ['id = $1', 'user_id = $2', 'deleted_at IS NULL'];
  let values;
  let query;

  if (isMastered) {
    values = [id, userId];
    if (workspaceId) {
      values.push(workspaceId);
      conditions.push(`workspace_id = $${values.length}`);
    }
    query = `
      UPDATE revision_items
      SET
        status = 'revised',
        revised_at = now(),
        last_reviewed_at = now(),
        review_count = COALESCE(review_count, 0) + 1,
        next_review_at = NULL,
        updated_at = now()
      WHERE ${conditions.join(' AND ')}
      RETURNING *;
    `;
  } else {
    const interval = validateIntervalDays(
      nextIntervalDays !== undefined ? nextIntervalDays : (current.intervalDays || 3)
    );
    const nextDate = computeNextReviewDate(validDate, interval);
    values = [id, userId, interval, nextDate];
    if (workspaceId) {
      values.push(workspaceId);
      conditions.push(`workspace_id = $${values.length}`);
    }
    query = `
      UPDATE revision_items
      SET
        status = 'pending',
        revised_at = NULL,
        interval_days = $3,
        next_review_at = $4::date,
        last_reviewed_at = now(),
        review_count = COALESCE(review_count, 0) + 1,
        updated_at = now()
      WHERE ${conditions.join(' AND ')}
      RETURNING *;
    `;
  }

  const result = await pool.query(query, values);
  if (result.rows.length === 0) {
    return null;
  }
  return mapRevisionItemRow(result.rows[0]);
}

