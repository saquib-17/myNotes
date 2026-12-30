import { Router } from 'express';
import { requireAuth as defaultRequireAuth } from '../auth/requireAuth.js';
import { requireCsrf, setNoCacheHeaders } from '../auth/csrf.js';
import * as defaultGoalRepo from '../goals/goalRepository.js';
import { resolveWorkspaceId } from '../workspaces/workspaceResolution.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(id) {
  return typeof id === 'string' && UUID_REGEX.test(id);
}

export function createGoalsRouter({
  goalRepository = defaultGoalRepo,
  resolveWorkspace = resolveWorkspaceId,
  requireAuthMiddleware = defaultRequireAuth,
} = {}) {
  const router = Router();

  router.use((req, res, next) => {
    setNoCacheHeaders(res);
    next();
  });
  router.use(requireAuthMiddleware);

  // GET /api/goals?month=YYYY-MM&status=active
  router.get('/', async (req, res, next) => {
    try {
      const { month, status } = req.query;
      const workspaceId = await resolveWorkspace(req);
      const result = await goalRepository.findGoalsByUserId({
        userId: req.user.id,
        workspaceId,
        month,
        status,
      });
      return res.status(200).json(result);
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: 'BadRequest', message: err.message });
      }
      return next(err);
    }
  });

  // POST /api/goals
  router.post('/', requireCsrf, async (req, res, next) => {
    try {
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        return res.status(400).json({ error: 'BadRequest', message: 'Request body must be a JSON object.' });
      }

      const allowedKeys = new Set([
        'title',
        'description',
        'periodType',
        'periodStart',
        'periodEnd',
        'targetValue',
        'currentValue',
        'unit',
        'status',
        'color',
        'workspaceId',
      ]);
      for (const key of Object.keys(req.body)) {
        if (!allowedKeys.has(key)) {
          return res.status(400).json({ error: 'BadRequest', message: `Unknown field: "${key}".` });
        }
      }

      const workspaceId = await resolveWorkspace(req);
      const created = await goalRepository.createGoal({
        userId: req.user.id,
        workspaceId,
        title: req.body.title,
        description: req.body.description,
        periodType: req.body.periodType,
        periodStart: req.body.periodStart,
        periodEnd: req.body.periodEnd,
        targetValue: req.body.targetValue,
        currentValue: req.body.currentValue,
        unit: req.body.unit,
        status: req.body.status,
        color: req.body.color,
      });

      return res.status(201).json(created);
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: 'BadRequest', message: err.message });
      }
      return next(err);
    }
  });

  // PATCH /api/goals/:id
  router.patch('/:id', requireCsrf, async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!isValidUuid(id)) {
        return res.status(400).json({ error: 'BadRequest', message: 'Invalid goal ID format.' });
      }
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        return res.status(400).json({ error: 'BadRequest', message: 'Request body must be a JSON object.' });
      }

      const allowedKeys = new Set([
        'title',
        'description',
        'periodType',
        'periodStart',
        'periodEnd',
        'targetValue',
        'currentValue',
        'unit',
        'status',
        'color',
        'workspaceId',
      ]);
      for (const key of Object.keys(req.body)) {
        if (!allowedKeys.has(key)) {
          return res.status(400).json({ error: 'BadRequest', message: `Unknown field: "${key}".` });
        }
      }

      const workspaceId = await resolveWorkspace(req);
      const updated = await goalRepository.updateGoal({
        id,
        userId: req.user.id,
        workspaceId,
        ...req.body,
      });

      if (!updated) {
        return res.status(404).json({ error: 'NotFound', message: 'Goal not found.' });
      }

      return res.status(200).json(updated);
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: 'BadRequest', message: err.message });
      }
      return next(err);
    }
  });

  // POST /api/goals/:id/increment
  router.post('/:id/increment', requireCsrf, async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!isValidUuid(id)) {
        return res.status(400).json({ error: 'BadRequest', message: 'Invalid goal ID format.' });
      }
      const delta = req.body?.delta !== undefined ? req.body.delta : 1;
      const workspaceId = await resolveWorkspace(req);

      const updated = await goalRepository.incrementGoal({
        id,
        userId: req.user.id,
        workspaceId,
        delta,
      });

      if (!updated) {
        return res.status(404).json({ error: 'NotFound', message: 'Goal not found.' });
      }

      return res.status(200).json(updated);
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: 'BadRequest', message: err.message });
      }
      return next(err);
    }
  });

  // DELETE /api/goals/:id
  router.delete('/:id', requireCsrf, async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!isValidUuid(id)) {
        return res.status(400).json({ error: 'BadRequest', message: 'Invalid goal ID format.' });
      }

      const workspaceId = await resolveWorkspace(req);
      const deleted = await goalRepository.deleteGoal({
        id,
        userId: req.user.id,
        workspaceId,
      });

      if (!deleted) {
        return res.status(404).json({ error: 'NotFound', message: 'Goal not found.' });
      }

      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

export const goalsRoutes = createGoalsRouter();
export default goalsRoutes;
