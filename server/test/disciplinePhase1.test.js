import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import session from 'express-session';
import { createApp } from '../src/app.js';
import { createAuthRouter } from '../src/routes/auth.routes.js';
import { createTasksRouter } from '../src/routes/tasks.routes.js';
import { createRevisionItemsRouter } from '../src/routes/revisionItems.routes.js';
import * as taskRepo from '../src/tasks/taskRepository.js';
import * as revisionRepo from '../src/revision/revisionItemRepository.js';

describe('Phase 1: Discipline & Spaced-Repetition Backend Tests', () => {
  const USER_A_ID = '11111111-1111-4111-8111-111111111111';
  const USER_B_ID = '22222222-2222-4222-8222-222222222222';
  const WS_A_ID = '00000000-0000-4000-8000-000000000001';

  describe('1. Pure Streak & Schedule Helpers', () => {
    it('computes consecutive daily streaks and preserves yesterday streak when today is pending', () => {
      const habit = { isRecurring: true, recurrenceRule: 'daily', targetCount: 1 };
      const logs = new Map([
        ['2026-12-26', { status: 'done', completedCount: 1 }],
        ['2026-12-27', { status: 'done', completedCount: 1 }],
        ['2026-12-28', { status: 'done', completedCount: 1 }],
      ]);

      // Today (2026-12-29) not yet logged -> preserves 3-day streak from yesterday
      assert.equal(taskRepo.computeTaskStreak(habit, logs, '2026-12-29'), 3);

      // Once today is logged -> streak becomes 4
      logs.set('2026-12-29', { status: 'done', completedCount: 1 });
      assert.equal(taskRepo.computeTaskStreak(habit, logs, '2026-12-29'), 4);
    });

    it('skips non-scheduled weekend days for weekdays habits without breaking streak', () => {
      const weekdayHabit = { isRecurring: true, recurrenceRule: 'weekdays', targetCount: 2 };
      // 2026-12-28 is Monday; 2026-12-25 is Friday; Sat/Sun (26, 27) are skipped
      const logs = new Map([
        ['2026-12-25', { status: 'done', completedCount: 2 }],
        ['2026-12-28', { status: 'done', completedCount: 2 }],
      ]);

      assert.equal(taskRepo.isTaskScheduledForDate(weekdayHabit, '2026-12-26'), false);
      assert.equal(taskRepo.isTaskScheduledForDate(weekdayHabit, '2026-12-28'), true);
      assert.equal(taskRepo.computeTaskStreak(weekdayHabit, logs, '2026-12-28'), 2);
    });

    it('checks custom recurrenceDays correctly', () => {
      const customHabit = { isRecurring: true, recurrenceRule: 'custom', recurrenceDays: [1, 3, 5] };
      // 2026-12-28 = Monday (1), 2026-12-29 = Tuesday (2)
      assert.equal(taskRepo.isTaskScheduledForDate(customHabit, '2026-12-28'), true);
      assert.equal(taskRepo.isTaskScheduledForDate(customHabit, '2026-12-29'), false);
    });
  });

  describe('2. Tasks Today & Task Logs API (/api/tasks/today & /api/tasks/:id/log)', () => {
    let app;
    let mockTasks;
    let mockLogs;

    beforeEach(() => {
      mockTasks = new Map();
      mockLogs = new Map(); // key: `${taskId}:${logDate}`
      let taskCounter = 1;

      const mockUsers = new Map([
        [USER_A_ID, { id: USER_A_ID, email: 'usera@example.com' }],
        [USER_B_ID, { id: USER_B_ID, email: 'userb@example.com' }],
      ]);

      const mockRequireAuth = async (req, res, next) => {
        const userId = req.headers['x-test-user-id'] || req.session?.userId;
        if (!userId || !mockUsers.has(userId)) {
          return res.status(401).json({ error: 'Unauthorized', message: 'Auth required.' });
        }
        req.user = mockUsers.get(userId);
        return next();
      };

      const mockTaskRepo = {
        ...taskRepo,
        async createTask({
          userId,
          workspaceId,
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
        }) {
          const id = `00000000-0000-4000-8000-${String(taskCounter++).padStart(12, '0')}`;
          const row = {
            id,
            userId,
            workspaceId,
            title,
            details,
            status,
            priority,
            dueDate,
            isRecurring,
            recurrenceRule: isRecurring ? (recurrenceRule || 'daily') : null,
            recurrenceDays: isRecurring ? recurrenceDays : null,
            targetCount,
            startTime,
            endTime,
            completedAt: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          mockTasks.set(id, row);
          return row;
        },

        async findTodayTasksAndHabits({ userId, workspaceId, date }) {
          const owned = Array.from(mockTasks.values()).filter(
            (t) => t.userId === userId && t.workspaceId === workspaceId
          );
          const habits = owned
            .filter((t) => t.isRecurring && taskRepo.isTaskScheduledForDate(t, date))
            .map((h) => {
              const logsMap = new Map();
              for (const log of mockLogs.values()) {
                if (log.taskId === h.id && log.logDate <= date) {
                  logsMap.set(log.logDate, log);
                }
              }
              const todayLog = logsMap.get(date) || {
                taskId: h.id,
                logDate: date,
                completedCount: 0,
                status: 'pending',
              };
              const isDoneToday = todayLog.status === 'done' || todayLog.completedCount >= (h.targetCount || 1);
              return {
                ...h,
                todayLog,
                completedCount: todayLog.completedCount,
                todayStatus: todayLog.status,
                isDoneToday,
                streak: taskRepo.computeTaskStreak(h, logsMap, date),
              };
            });

          const oneOffTasks = owned.filter(
            (t) => !t.isRecurring && t.dueDate && t.dueDate <= date
          );
          return {
            date,
            habits,
            oneOffTasks,
            summary: {
              habitsTotal: habits.length,
              habitsDone: habits.filter((h) => h.isDoneToday).length,
              oneOffTotal: oneOffTasks.length,
              oneOffDone: oneOffTasks.filter((t) => t.status === 'completed').length,
            },
          };
        },

        async upsertTaskLog({ taskId, userId, workspaceId, date, completedCount, status }) {
          const task = mockTasks.get(taskId);
          if (!task || task.userId !== userId || task.workspaceId !== workspaceId) {
            return { notFound: true };
          }
          const target = task.targetCount || 1;
          const finalCount = completedCount !== undefined ? completedCount : (status === 'done' ? target : 0);
          const finalStatus = status || (finalCount >= target ? 'done' : 'pending');
          const log = {
            id: `log-${taskId}-${date}`,
            taskId,
            workspaceId,
            logDate: date,
            completedCount: finalCount,
            status: finalStatus,
          };
          mockLogs.set(`${taskId}:${date}`, log);
          return { log, task };
        },
      };

      const sessionMiddleware = session({
        secret: 'test-secret-for-phase1-discipline-32-chars',
        resave: false,
        saveUninitialized: false,
      });

      const authRouter = createAuthRouter({
        authRepository: { findUserByEmail: async () => null, createUser: async () => null, findUserById: async () => null },
        requireAuthMiddleware: mockRequireAuth,
      });

      const tasksRouter = createTasksRouter({
        taskRepository: mockTaskRepo,
        resolveWorkspace: async () => WS_A_ID,
        requireAuthMiddleware: mockRequireAuth,
      });

      app = createApp({ sessionMiddleware, authRouter, tasksRouter });
    });

    it('creates a recurring habit, logs completions per date without overwriting past days, and computes streak', async () => {
      const agent = request.agent(app);
      const csrfRes = await agent.get('/api/auth/csrf');
      const csrfToken = csrfRes.body.csrfToken;

      const createRes = await agent
        .post('/api/tasks')
        .set('x-test-user-id', USER_A_ID)
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Solve 2 DSA Problems',
          isRecurring: true,
          recurrenceRule: 'daily',
          targetCount: 2,
          startTime: '06:00',
          endTime: '07:30',
        });

      assert.equal(createRes.status, 201);
      assert.equal(createRes.body.isRecurring, true);
      assert.equal(createRes.body.targetCount, 2);
      const habitId = createRes.body.id;

      // Log yesterday (2026-12-28) as done (2/2)
      const logYesterday = await agent
        .post(`/api/tasks/${habitId}/log`)
        .set('x-test-user-id', USER_A_ID)
        .set('x-csrf-token', csrfToken)
        .send({ date: '2026-12-28', completedCount: 2, status: 'done' });
      assert.equal(logYesterday.status, 200);

      // Log today (2026-12-29) as partial (1/2)
      const logTodayPartial = await agent
        .post(`/api/tasks/${habitId}/log`)
        .set('x-test-user-id', USER_A_ID)
        .set('x-csrf-token', csrfToken)
        .send({ date: '2026-12-29', completedCount: 1 });
      assert.equal(logTodayPartial.status, 200);
      assert.equal(logTodayPartial.body.log.status, 'pending');

      // Yesterday's log must still be intact
      assert.equal(mockLogs.get(`${habitId}:2026-12-28`).completedCount, 2);

      // Fetch /api/tasks/today for 2026-12-29
      const todayRes = await agent
        .get('/api/tasks/today?date=2026-12-29')
        .set('x-test-user-id', USER_A_ID);
      assert.equal(todayRes.status, 200);
      assert.equal(todayRes.body.habits.length, 1);
      assert.equal(todayRes.body.habits[0].completedCount, 1);
      assert.equal(todayRes.body.habits[0].streak, 1);
      assert.equal(todayRes.body.summary.habitsDone, 0);

      // Complete today (2/2)
      await agent
        .post(`/api/tasks/${habitId}/log`)
        .set('x-test-user-id', USER_A_ID)
        .set('x-csrf-token', csrfToken)
        .send({ date: '2026-12-29', completedCount: 2 });

      const todayDoneRes = await agent
        .get('/api/tasks/today?date=2026-12-29')
        .set('x-test-user-id', USER_A_ID);
      assert.equal(todayDoneRes.body.habits[0].isDoneToday, true);
      assert.equal(todayDoneRes.body.habits[0].streak, 2);
      assert.equal(todayDoneRes.body.summary.habitsDone, 1);

      // User B cannot log User A's habit
      const userBRes = await agent
        .post(`/api/tasks/${habitId}/log`)
        .set('x-test-user-id', USER_B_ID)
        .set('x-csrf-token', csrfToken)
        .send({ date: '2026-12-29', completedCount: 2 });
      assert.equal(userBRes.status, 404);
    });
  });

  describe('3. Revision Due & Spaced-Repetition Review API (/api/revision/due & /api/revision/:id/review)', () => {
    let app;
    let mockItems;

    beforeEach(() => {
      mockItems = new Map();
      let revCounter = 1;

      const mockUsers = new Map([
        [USER_A_ID, { id: USER_A_ID, email: 'usera@example.com' }],
      ]);

      const mockRequireAuth = async (req, res, next) => {
        const userId = req.headers['x-test-user-id'] || req.session?.userId;
        if (!userId || !mockUsers.has(userId)) {
          return res.status(401).json({ error: 'Unauthorized', message: 'Auth required.' });
        }
        req.user = mockUsers.get(userId);
        return next();
      };

      const mockRevisionRepo = {
        ...revisionRepo,
        async createRevisionItem({
          userId,
          workspaceId,
          title,
          details = null,
          subject = null,
          status = 'pending',
          intervalDays = 3,
          nextReviewAt,
          sourceUrl = null,
        }) {
          const id = `10000000-0000-4000-8000-${String(revCounter++).padStart(12, '0')}`;
          const computedNext = nextReviewAt !== undefined
            ? nextReviewAt
            : revisionRepo.computeNextReviewDate('2026-12-29', intervalDays);
          const item = {
            id,
            userId,
            workspaceId,
            title,
            details,
            subject,
            status,
            intervalDays,
            nextReviewAt: computedNext,
            reviewCount: 0,
            lastReviewedAt: null,
            sourceUrl,
          };
          mockItems.set(id, item);
          return item;
        },

        async findDueRevisionItems({ userId, workspaceId, date }) {
          const items = Array.from(mockItems.values()).filter(
            (item) =>
              item.userId === userId &&
              item.workspaceId === workspaceId &&
              item.status !== 'revised' &&
              (!item.nextReviewAt || item.nextReviewAt <= date)
          );
          return { date, items, total: items.length };
        },

        async reviewRevisionItem({ id, userId, workspaceId, nextIntervalDays, mastered, date }) {
          const item = mockItems.get(id);
          if (!item || item.userId !== userId || item.workspaceId !== workspaceId) {
            return null;
          }
          const updated = mastered
            ? {
                ...item,
                status: 'revised',
                reviewCount: item.reviewCount + 1,
                lastReviewedAt: new Date().toISOString(),
                nextReviewAt: null,
              }
            : {
                ...item,
                status: 'pending',
                intervalDays: nextIntervalDays || item.intervalDays,
                nextReviewAt: revisionRepo.computeNextReviewDate(date || '2026-12-29', nextIntervalDays || item.intervalDays),
                reviewCount: item.reviewCount + 1,
                lastReviewedAt: new Date().toISOString(),
              };
          mockItems.set(id, updated);
          return updated;
        },
      };

      const sessionMiddleware = session({
        secret: 'test-secret-for-phase1-revision-32-chars',
        resave: false,
        saveUninitialized: false,
      });

      const authRouter = createAuthRouter({
        authRepository: { findUserByEmail: async () => null, createUser: async () => null, findUserById: async () => null },
        requireAuthMiddleware: mockRequireAuth,
      });

      const revisionItemsRouter = createRevisionItemsRouter({
        revisionItemRepository: mockRevisionRepo,
        resolveWorkspace: async () => WS_A_ID,
        requireAuthMiddleware: mockRequireAuth,
      });

      app = createApp({ sessionMiddleware, authRouter, revisionItemsRouter });
    });

    it('supports /api/revision/due and /api/revision/:id/review rescheduling and mastery', async () => {
      const agent = request.agent(app);
      const csrfRes = await agent.get('/api/auth/csrf');
      const csrfToken = csrfRes.body.csrfToken;

      const createRes = await agent
        .post('/api/revision')
        .set('x-test-user-id', USER_A_ID)
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Binary Search on Answer',
          topic: 'DSA',
          intervalDays: 3,
          nextReviewAt: '2026-12-29',
          sourceUrl: 'https://leetcode.com/problems/koko-eating-bananas/',
        });

      assert.equal(createRes.status, 201);
      assert.equal(createRes.body.nextReviewAt, '2026-12-29');
      const itemId = createRes.body.id;

      // Due on 2026-12-29
      const dueRes = await agent
        .get('/api/revision/due?date=2026-12-29')
        .set('x-test-user-id', USER_A_ID);
      assert.equal(dueRes.status, 200);
      assert.equal(dueRes.body.items.length, 1);

      // Reschedule +7d
      const reviewRes = await agent
        .post(`/api/revision/${itemId}/review`)
        .set('x-test-user-id', USER_A_ID)
        .set('x-csrf-token', csrfToken)
        .send({ nextIntervalDays: 7, date: '2026-12-29' });
      assert.equal(reviewRes.status, 200);
      assert.equal(reviewRes.body.reviewCount, 1);
      assert.equal(reviewRes.body.nextReviewAt, '2027-01-05');

      // No longer due on 2026-12-29
      const dueAfterRes = await agent
        .get('/api/revision/due?date=2026-12-29')
        .set('x-test-user-id', USER_A_ID);
      assert.equal(dueAfterRes.body.items.length, 0);

      // Mark Mastered
      const masteredRes = await agent
        .post(`/api/revision/${itemId}/review`)
        .set('x-test-user-id', USER_A_ID)
        .set('x-csrf-token', csrfToken)
        .send({ mastered: true });
      assert.equal(masteredRes.status, 200);
      assert.equal(masteredRes.body.status, 'revised');
      assert.equal(masteredRes.body.reviewCount, 2);
      assert.equal(masteredRes.body.nextReviewAt, null);
    });
  });
});
