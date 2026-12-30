import { getPool } from '../db/pool.js';

export const BUDGET_LIMITS = {
  MAX_CATEGORY_LENGTH: 40,
  MAX_NOTE_LENGTH: 200,
  MAX_CURRENCY_LENGTH: 8,
  ALLOWED_ENTRY_TYPES: ['planned', 'actual'],
};

function formatDateOnly(val) {
  if (!val) return null;
  if (typeof val === 'string') return val.slice(0, 10);
  if (val instanceof Date && !isNaN(val.getTime())) return val.toISOString().slice(0, 10);
  return null;
}

export function validateMonth(monthStr) {
  if (typeof monthStr !== 'string' || !/^\d{4}-\d{2}$/.test(monthStr)) {
    const err = new Error('Field "month" must be in YYYY-MM format.');
    err.status = 400;
    throw err;
  }
  const [, m] = monthStr.split('-').map(Number);
  if (m < 1 || m > 12) {
    const err = new Error('Field "month" has an invalid month.');
    err.status = 400;
    throw err;
  }
  return monthStr;
}

export function validateDateString(dateStr, fieldName = 'date') {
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

export function validateAmount(amount, { allowZero = false } = {}) {
  const num = Number(amount);
  if (!Number.isFinite(num) || (allowZero ? num < 0 : num <= 0) || num > 999999999) {
    const err = new Error(allowZero ? 'Amount must be a non-negative number.' : 'Amount must be greater than 0.');
    err.status = 400;
    throw err;
  }
  return Math.round(num * 100) / 100;
}

export function validateCategory(category) {
  if (category === undefined || category === null) return 'General';
  if (typeof category !== 'string') {
    const err = new Error('Category must be a string.');
    err.status = 400;
    throw err;
  }
  const trimmed = category.trim();
  if (!trimmed) return 'General';
  if (trimmed.length > BUDGET_LIMITS.MAX_CATEGORY_LENGTH) {
    const err = new Error(`Category cannot exceed ${BUDGET_LIMITS.MAX_CATEGORY_LENGTH} characters.`);
    err.status = 400;
    throw err;
  }
  return trimmed;
}

export function validateEntryType(entryType) {
  if (entryType === undefined || entryType === null) return 'actual';
  if (typeof entryType !== 'string' || !BUDGET_LIMITS.ALLOWED_ENTRY_TYPES.includes(entryType.toLowerCase())) {
    const err = new Error(`entryType must be one of: ${BUDGET_LIMITS.ALLOWED_ENTRY_TYPES.join(', ')}.`);
    err.status = 400;
    throw err;
  }
  return entryType.toLowerCase();
}

export function validateNote(note) {
  if (note === undefined || note === null) return null;
  if (typeof note !== 'string') {
    const err = new Error('Note must be a string.');
    err.status = 400;
    throw err;
  }
  const trimmed = note.trim();
  if (!trimmed) return null;
  if (trimmed.length > BUDGET_LIMITS.MAX_NOTE_LENGTH) {
    const err = new Error(`Note cannot exceed ${BUDGET_LIMITS.MAX_NOTE_LENGTH} characters.`);
    err.status = 400;
    throw err;
  }
  return trimmed;
}

function getMonthBounds(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    start: `${monthStr}-01`,
    end: `${monthStr}-${String(lastDay).padStart(2, '0')}`,
    daysInMonth: lastDay,
  };
}

export function computeBudgetSummary({ budgetRow, expenseRows, month, today }) {
  const { start, end, daysInMonth } = getMonthBounds(month);
  const totalLimit = budgetRow ? Number(budgetRow.total_limit ?? budgetRow.totalLimit ?? 0) : 0;
  const currency = budgetRow?.currency || 'INR';
  const categoryLimits = budgetRow?.category_limits ?? budgetRow?.categoryLimits ?? {};

  let actualSpent = 0;
  let plannedTotal = 0;
  let todaySpent = 0;
  const categoryMap = new Map();

  for (const exp of expenseRows) {
    const amt = Number(exp.amount);
    const cat = exp.category || 'General';
    const type = exp.entry_type ?? exp.entryType ?? 'actual';
    const expDate = formatDateOnly(exp.expense_date ?? exp.expenseDate);

    if (!categoryMap.has(cat)) {
      categoryMap.set(cat, {
        category: cat,
        actual: 0,
        planned: 0,
        limit: Number(categoryLimits[cat] || 0),
      });
    }
    const catEntry = categoryMap.get(cat);

    if (type === 'actual') {
      actualSpent += amt;
      catEntry.actual = Math.round((catEntry.actual + amt) * 100) / 100;
      if (expDate === today) {
        todaySpent += amt;
      }
    } else {
      plannedTotal += amt;
      catEntry.planned = Math.round((catEntry.planned + amt) * 100) / 100;
    }
  }

  actualSpent = Math.round(actualSpent * 100) / 100;
  plannedTotal = Math.round(plannedTotal * 100) / 100;
  todaySpent = Math.round(todaySpent * 100) / 100;
  const remaining = Math.round((totalLimit - actualSpent) * 100) / 100;

  let daysLeft = 0;
  if (today < start) {
    daysLeft = daysInMonth;
  } else if (today <= end) {
    const todayDay = Number(today.slice(8, 10));
    daysLeft = Math.max(1, daysInMonth - todayDay + 1);
  }

  const dailySafeSpend = daysLeft > 0 ? Math.round((Math.max(0, remaining) / daysLeft) * 100) / 100 : 0;

  return {
    month,
    today,
    totalLimit,
    currency,
    categoryLimits,
    actualSpent,
    plannedTotal,
    remaining,
    todaySpent,
    daysLeft,
    dailySafeSpend,
    byCategory: Array.from(categoryMap.values()),
  };
}

function mapExpenseRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    expenseDate: formatDateOnly(row.expense_date),
    amount: Number(row.amount),
    category: row.category,
    entryType: row.entry_type,
    note: row.note,
    createdAt: row.created_at ? row.created_at.toISOString() : null,
    updatedAt: row.updated_at ? row.updated_at.toISOString() : null,
  };
}

export async function getBudgetSummary({
  userId,
  workspaceId,
  month,
  today = new Date().toISOString().slice(0, 10),
  pool = getPool(),
}) {
  const validMonth = validateMonth(month);
  const validToday = validateDateString(today, 'today');
  const { start, end } = getMonthBounds(validMonth);

  const [budgetRes, expRes] = await Promise.all([
    pool.query(
      `SELECT * FROM budgets WHERE user_id = $1 AND workspace_id = $2 AND month = $3;`,
      [userId, workspaceId, validMonth]
    ),
    pool.query(
      `
      SELECT expense_date, amount, category, entry_type
      FROM expenses
      WHERE user_id = $1 AND workspace_id = $2
        AND expense_date >= $3::date AND expense_date <= $4::date;
      `,
      [userId, workspaceId, start, end]
    ),
  ]);

  return computeBudgetSummary({
    budgetRow: budgetRes.rows[0] || null,
    expenseRows: expRes.rows,
    month: validMonth,
    today: validToday,
  });
}

export async function upsertBudget({
  userId,
  workspaceId,
  month,
  totalLimit,
  currency = 'INR',
  categoryLimits = {},
  pool = getPool(),
}) {
  const validMonth = validateMonth(month);
  const validLimit = validateAmount(totalLimit, { allowZero: true });
  const validCurrency = typeof currency === 'string' && currency.trim()
    ? currency.trim().slice(0, BUDGET_LIMITS.MAX_CURRENCY_LENGTH).toUpperCase()
    : 'INR';
  const validCatLimits = categoryLimits && typeof categoryLimits === 'object' && !Array.isArray(categoryLimits)
    ? categoryLimits
    : {};

  const result = await pool.query(
    `
    INSERT INTO budgets (user_id, workspace_id, month, total_limit, currency, category_limits)
    VALUES ($1, $2, $3, $4, $5, $6::jsonb)
    ON CONFLICT (user_id, workspace_id, month)
    DO UPDATE SET
      total_limit = EXCLUDED.total_limit,
      currency = EXCLUDED.currency,
      category_limits = EXCLUDED.category_limits,
      updated_at = now()
    RETURNING *;
    `,
    [userId, workspaceId, validMonth, validLimit, validCurrency, JSON.stringify(validCatLimits)]
  );

  const row = result.rows[0];
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    month: row.month,
    totalLimit: Number(row.total_limit),
    currency: row.currency,
    categoryLimits: row.category_limits || {},
  };
}

export async function findExpenses({
  userId,
  workspaceId,
  month,
  date,
  category,
  entryType,
  pool = getPool(),
}) {
  const validMonth = validateMonth(month);
  const { start, end } = getMonthBounds(validMonth);
  const conditions = ['user_id = $1', 'workspace_id = $2', 'expense_date >= $3::date', 'expense_date <= $4::date'];
  const values = [userId, workspaceId, start, end];

  if (date) {
    values.push(validateDateString(date, 'date'));
    conditions.push(`expense_date = $${values.length}::date`);
  }
  if (category) {
    values.push(validateCategory(category));
    conditions.push(`category = $${values.length}`);
  }
  if (entryType) {
    values.push(validateEntryType(entryType));
    conditions.push(`entry_type = $${values.length}`);
  }

  const result = await pool.query(
    `
    SELECT *
    FROM expenses
    WHERE ${conditions.join(' AND ')}
    ORDER BY expense_date DESC, created_at DESC, id ASC;
    `,
    values
  );

  const expenses = result.rows.map(mapExpenseRow);
  return { expenses, total: expenses.length };
}

export async function createExpense({
  userId,
  workspaceId,
  expenseDate,
  amount,
  category = 'General',
  entryType = 'actual',
  note = null,
  pool = getPool(),
}) {
  const validDate = validateDateString(expenseDate, 'expenseDate');
  const validAmount = validateAmount(amount);
  const validCategory = validateCategory(category);
  const validType = validateEntryType(entryType);
  const validNote = validateNote(note);

  const result = await pool.query(
    `
    INSERT INTO expenses (user_id, workspace_id, expense_date, amount, category, entry_type, note)
    VALUES ($1, $2, $3::date, $4, $5, $6, $7)
    RETURNING *;
    `,
    [userId, workspaceId, validDate, validAmount, validCategory, validType, validNote]
  );

  return mapExpenseRow(result.rows[0]);
}

export async function updateExpense({
  id,
  userId,
  workspaceId,
  expenseDate,
  amount,
  category,
  entryType,
  note,
  pool = getPool(),
}) {
  const existingRes = await pool.query(
    `SELECT * FROM expenses WHERE id = $1 AND user_id = $2 AND workspace_id = $3;`,
    [id, userId, workspaceId]
  );
  if (existingRes.rows.length === 0) return null;
  const existing = mapExpenseRow(existingRes.rows[0]);

  const finalDate = expenseDate !== undefined ? validateDateString(expenseDate, 'expenseDate') : existing.expenseDate;
  const finalAmount = amount !== undefined ? validateAmount(amount) : existing.amount;
  const finalCategory = category !== undefined ? validateCategory(category) : existing.category;
  const finalType = entryType !== undefined ? validateEntryType(entryType) : existing.entryType;
  const finalNote = note !== undefined ? validateNote(note) : existing.note;

  const result = await pool.query(
    `
    UPDATE expenses
    SET
      expense_date = $4::date,
      amount = $5,
      category = $6,
      entry_type = $7,
      note = $8,
      updated_at = now()
    WHERE id = $1 AND user_id = $2 AND workspace_id = $3
    RETURNING *;
    `,
    [id, userId, workspaceId, finalDate, finalAmount, finalCategory, finalType, finalNote]
  );

  return mapExpenseRow(result.rows[0]);
}

export async function deleteExpense({ id, userId, workspaceId, pool = getPool() }) {
  const result = await pool.query(
    `DELETE FROM expenses WHERE id = $1 AND user_id = $2 AND workspace_id = $3 RETURNING id;`,
    [id, userId, workspaceId]
  );
  return (result.rowCount ?? 0) > 0;
}
