import { Router } from 'express';
import { requireAuth as defaultRequireAuth } from '../auth/requireAuth.js';
import { requireCsrf, setNoCacheHeaders } from '../auth/csrf.js';
import * as defaultCalendarService from '../calendar/calendarService.js';
import * as defaultEventRepo from '../calendar/calendarEventRepository.js';
import { resolveWorkspaceId } from '../workspaces/workspaceResolution.js';
import { getTodayUtcString } from '../tasks/taskRepository.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(id) {
  return typeof id === 'string' && UUID_REGEX.test(id);
}

export function createCalendarRouter({
  calendarService = defaultCalendarService,
  calendarEventRepository = defaultEventRepo,
  resolveWorkspace = resolveWorkspaceId,
  requireAuthMiddleware = defaultRequireAuth,
} = {}) {
  const router = Router();

  router.use((req, res, next) => {
    setNoCacheHeaders(res);
    next();
  });
  router.use(requireAuthMiddleware);

  // GET /api/calendar/range?start=YYYY-MM-DD&end=YYYY-MM-DD
  router.get('/range', async (req, res, next) => {
    try {
      const { start, end } = req.query;
      if (!start || !end) {
        return res.status(400).json({
          error: 'BadRequest',
          message: 'Query parameters "start" and "end" are required (YYYY-MM-DD).',
        });
      }
      const workspaceId = await resolveWorkspace(req);
      const data = await calendarService.getCalendarRange({
        userId: req.user.id,
        workspaceId,
        start,
        end,
      });
      return res.status(200).json(data);
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: 'BadRequest', message: err.message });
      }
      return next(err);
    }
  });

  // GET /api/calendar/day?date=YYYY-MM-DD
  router.get('/day', async (req, res, next) => {
    try {
      const date = req.query.date || getTodayUtcString();
      const workspaceId = await resolveWorkspace(req);
      const data = await calendarService.getCalendarDay({
        userId: req.user.id,
        workspaceId,
        date,
      });
      return res.status(200).json(data);
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: 'BadRequest', message: err.message });
      }
      return next(err);
    }
  });

  // POST /api/calendar/events
  router.post('/events', requireCsrf, async (req, res, next) => {
    try {
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        return res.status(400).json({ error: 'BadRequest', message: 'Request body must be a JSON object.' });
      }
      const workspaceId = await resolveWorkspace(req);
      const created = await calendarEventRepository.createCalendarEvent({
        userId: req.user.id,
        workspaceId,
        title: req.body.title,
        eventDate: req.body.eventDate,
        startTime: req.body.startTime,
        category: req.body.category,
        note: req.body.note,
        isYearly: req.body.isYearly,
      });
      return res.status(201).json(created);
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: 'BadRequest', message: err.message });
      }
      return next(err);
    }
  });

  // PATCH /api/calendar/events/:id
  router.patch('/events/:id', requireCsrf, async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!isValidUuid(id)) {
        return res.status(400).json({ error: 'BadRequest', message: 'Invalid event ID format.' });
      }
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        return res.status(400).json({ error: 'BadRequest', message: 'Request body must be a JSON object.' });
      }
      const workspaceId = await resolveWorkspace(req);
      const updated = await calendarEventRepository.updateCalendarEvent({
        id,
        userId: req.user.id,
        workspaceId,
        title: req.body.title,
        eventDate: req.body.eventDate,
        startTime: req.body.startTime,
        category: req.body.category,
        note: req.body.note,
        isYearly: req.body.isYearly,
      });
      if (!updated) {
        return res.status(404).json({ error: 'NotFound', message: 'Calendar event not found.' });
      }
      return res.status(200).json(updated);
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: 'BadRequest', message: err.message });
      }
      return next(err);
    }
  });

  // DELETE /api/calendar/events/:id
  router.delete('/events/:id', requireCsrf, async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!isValidUuid(id)) {
        return res.status(400).json({ error: 'BadRequest', message: 'Invalid event ID format.' });
      }
      const workspaceId = await resolveWorkspace(req);
      const deleted = await calendarEventRepository.deleteCalendarEvent({
        id,
        userId: req.user.id,
        workspaceId,
      });
      if (!deleted) {
        return res.status(404).json({ error: 'NotFound', message: 'Calendar event not found.' });
      }
      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

export const calendarRoutes = createCalendarRouter();
export default calendarRoutes;
