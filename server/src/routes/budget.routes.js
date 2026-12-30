import { Router } from 'express';
import { requireAuth as defaultRequireAuth } from '../auth/requireAuth.js';
import { requireCsrf, setNoCacheHeaders } from '../auth/csrf.js';
import * as defaultBudgetRepo from '../budget/budgetRepository.js';
import { resolveWorkspaceId } from '../workspaces/workspaceResolution.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(id) {
  return typeof id === 'string' && UUID_REGEX.test(id);
}

function getCurrentMonthUtc() {
  return new Date().toISOString().slice(0, 7);
}

function getTodayUtc() {
  return new Date().toISOString().slice(0, 10);
}

export function createBudgetRouter({
  budgetRepository = defaultBudgetRepo,
  resolveWorkspace = resolveWorkspaceId,
  requireAuthMiddleware = defaultRequireAuth,
} = {}) {
  const router = Router();

  router.use((req, res, next) => {
    setNoCacheHeaders(res);
    next();
  });
  router.use(requireAuthMiddleware);

  // GET /api/budget/summary?month=YYYY-MM&today=YYYY-MM-DD
  router.get('/summary', async (req, res, next) => {
    try {
      const month = req.query.month || getCurrentMonthUtc();
      const today = req.query.today || getTodayUtc();
      const workspaceId = await resolveWorkspace(req);
      const summary = await budgetRepository.getBudgetSummary({
        userId: req.user.id,
        workspaceId,
        month,
        today,
      });
      return res.status(200).json(summary);
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: 'BadRequest', message: err.message });
      }
      return next(err);
    }
  });

  // PUT /api/budget
  router.put('/', requireCsrf, async (req, res, next) => {
    try {
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        return res.status(400).json({ error: 'BadRequest', message: 'Request body must be a JSON object.' });
      }
      const workspaceId = await resolveWorkspace(req);
      const budget = await budgetRepository.upsertBudget({
        userId: req.user.id,
        workspaceId,
        month: req.body.month || getCurrentMonthUtc(),
        totalLimit: req.body.totalLimit,
        currency: req.body.currency,
        categoryLimits: req.body.categoryLimits,
      });
      return res.status(200).json(budget);
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: 'BadRequest', message: err.message });
      }
      return next(err);
    }
  });

  // GET /api/budget/expenses?month=YYYY-MM
  router.get('/expenses', async (req, res, next) => {
    try {
      const month = req.query.month || getCurrentMonthUtc();
      const { date, category, entryType } = req.query;
      const workspaceId = await resolveWorkspace(req);
      const result = await budgetRepository.findExpenses({
        userId: req.user.id,
        workspaceId,
        month,
        date,
        category,
        entryType,
      });
      return res.status(200).json(result);
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: 'BadRequest', message: err.message });
      }
      return next(err);
    }
  });

  // POST /api/budget/expenses
  router.post('/expenses', requireCsrf, async (req, res, next) => {
    try {
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        return res.status(400).json({ error: 'BadRequest', message: 'Request body must be a JSON object.' });
      }
      const workspaceId = await resolveWorkspace(req);
      const created = await budgetRepository.createExpense({
        userId: req.user.id,
        workspaceId,
        expenseDate: req.body.expenseDate || getTodayUtc(),
        amount: req.body.amount,
        category: req.body.category,
        entryType: req.body.entryType,
        note: req.body.note,
      });
      return res.status(201).json(created);
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: 'BadRequest', message: err.message });
      }
      return next(err);
    }
  });

  // PATCH /api/budget/expenses/:id
  router.patch('/expenses/:id', requireCsrf, async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!isValidUuid(id)) {
        return res.status(400).json({ error: 'BadRequest', message: 'Invalid expense ID format.' });
      }
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        return res.status(400).json({ error: 'BadRequest', message: 'Request body must be a JSON object.' });
      }
      const workspaceId = await resolveWorkspace(req);
      const updated = await budgetRepository.updateExpense({
        id,
        userId: req.user.id,
        workspaceId,
        expenseDate: req.body.expenseDate,
        amount: req.body.amount,
        category: req.body.category,
        entryType: req.body.entryType,
        note: req.body.note,
      });
      if (!updated) {
        return res.status(404).json({ error: 'NotFound', message: 'Expense not found.' });
      }
      return res.status(200).json(updated);
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: 'BadRequest', message: err.message });
      }
      return next(err);
    }
  });

  // DELETE /api/budget/expenses/:id
  router.delete('/expenses/:id', requireCsrf, async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!isValidUuid(id)) {
        return res.status(400).json({ error: 'BadRequest', message: 'Invalid expense ID format.' });
      }
      const workspaceId = await resolveWorkspace(req);
      const deleted = await budgetRepository.deleteExpense({
        id,
        userId: req.user.id,
        workspaceId,
      });
      if (!deleted) {
        return res.status(404).json({ error: 'NotFound', message: 'Expense not found.' });
      }
      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

export const budgetRoutes = createBudgetRouter();
export default budgetRoutes;
