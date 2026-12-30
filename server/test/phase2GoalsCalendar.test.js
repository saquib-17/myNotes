import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import session from 'express-session';
import { createApp } from '../src/app.js';
import { createAuthRouter } from '../src/routes/auth.routes.js';
import { createGoalsRouter } from '../src/routes/goals.routes.js';
import { createCalendarRouter } from '../src/routes/calendar.routes.js';
import * as goalRepo from '../src/goals/goalRepository.js';

describe('Phase 2: Goals & Unified Calendar Backend Tests', () => {
  const USER_A_ID = '11111111-1111-4111-8111-111111111111';
  const USER_B_ID = '22222222-2222-4222-8222-222222222222';
  const WS_A_ID = '00000000-0000-4000-8000-000000000001';
  const WS_B_ID = '00000000-0000-4000-8000-000000000002';

  let app;
  let mockGoals;

  beforeEach(() => {
    mockGoals = new Map();
    let goalCounter = 1;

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

    const resolveWorkspace = async (req) => {
      return req.headers['x-workspace-id'] || WS_A_ID;
    };

    const mockGoalRepo = {
      ...goalRepo,
      async findGoalsByUserId({ userId, workspaceId, month, status }) {
        let items = Array.from(mockGoals.values()).filter(
          (g) => g.userId === userId && g.workspaceId === workspaceId
        );
        if (month) {
          const [y, m] = month.split('-').map(Number);
          const monthStart = `${month}-01`;
          const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
          const monthEnd = `${month}-${String(lastDay).padStart(2, '0')}`;
          items = items.filter((g) => g.periodStart <= monthEnd && g.periodEnd >= monthStart);
        }
        if (status) {
          items = items.filter((g) => g.status === status);
        }
        return { goals: items, total: items.length };
      },

      async createGoal({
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
      }) {
        const validTitle = goalRepo.validateGoalTitle(title);
        const validStart = goalRepo.validateGoalDate(periodStart, 'periodStart');
        const validEnd = goalRepo.validateGoalDate(periodEnd, 'periodEnd');
        const validTarget = goalRepo.validateTargetValue(targetValue);
        const validCurrent = goalRepo.validateCurrentValue(currentValue);
        const id = `20000000-0000-4000-8000-${String(goalCounter++).padStart(12, '0')}`;
        const goal = {
          id,
          userId,
          workspaceId,
          title: validTitle,
          description,
          periodType,
          periodStart: validStart,
          periodEnd: validEnd,
          targetValue: validTarget,
          currentValue: validCurrent,
          unit,
          status: validCurrent >= validTarget ? 'completed' : status,
          color,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        mockGoals.set(id, goal);
        return goal;
      },

      async updateGoal({ id, userId, workspaceId, ...updates }) {
        const existing = mockGoals.get(id);
        if (!existing || existing.userId !== userId || existing.workspaceId !== workspaceId) {
          return null;
        }
        const updated = {
          ...existing,
          ...updates,
          updatedAt: new Date().toISOString(),
        };
        mockGoals.set(id, updated);
        return updated;
      },

      async incrementGoal({ id, userId, workspaceId, delta = 1 }) {
        const existing = mockGoals.get(id);
        if (!existing || existing.userId !== userId || existing.workspaceId !== workspaceId) {
          return null;
        }
        const nextValue = Math.max(0, existing.currentValue + delta);
        let nextStatus = existing.status;
        if (nextValue >= existing.targetValue && existing.status === 'active') {
          nextStatus = 'completed';
        } else if (nextValue < existing.targetValue && existing.status === 'completed') {
          nextStatus = 'active';
        }
        const updated = {
          ...existing,
          currentValue: nextValue,
          status: nextStatus,
          updatedAt: new Date().toISOString(),
        };
        mockGoals.set(id, updated);
        return updated;
      },

      async deleteGoal({ id, userId, workspaceId }) {
        const existing = mockGoals.get(id);
        if (!existing || existing.userId !== userId || existing.workspaceId !== workspaceId) {
          return false;
        }
        mockGoals.delete(id);
        return true;
      },
    };

    const mockCalendarService = {
      async getCalendarRange({ userId, workspaceId, start, end }) {
        const goals = Array.from(mockGoals.values()).filter(
          (g) =>
            g.userId === userId &&
            g.workspaceId === workspaceId &&
            g.status !== 'archived' &&
            g.periodStart <= end &&
            g.periodEnd >= start
        );
        return {
          start,
          end,
          days: {
            [start]: {
              date: start,
              habitsDone: 1,
              habitsTotal: 2,
              tasksDue: 1,
              tasksDone: 0,
              revisionsDue: 2,
            },
          },
          goals,
        };
      },

      async getCalendarDay({ userId, workspaceId, date }) {
        const goals = Array.from(mockGoals.values()).filter(
          (g) =>
            g.userId === userId &&
            g.workspaceId === workspaceId &&
            g.status !== 'archived' &&
            g.periodStart <= date &&
            g.periodEnd >= date
        );
        return {
          date,
          habits: [
            { id: 'hab-1', title: 'Morning DSA', targetCount: 1, completedCount: 1, isDoneToday: true, streak: 3, startTime: '06:00', endTime: '07:00' },
          ],
          oneOffTasks: [],
          revisions: [{ id: 'rev-1', title: 'Graph BFS', subject: 'DSA', nextReviewAt: date, reviewCount: 1 }],
          goals,
          summary: { habitsTotal: 1, habitsDone: 1, oneOffTotal: 0, oneOffDone: 0, revisionsDue: 1, activeGoals: goals.length },
        };
      },
    };

    const sessionMiddleware = session({
      secret: 'test-secret-for-phase2-goals-calendar-32c',
      resave: false,
      saveUninitialized: false,
    });

    const authRouter = createAuthRouter({
      authRepository: { findUserByEmail: async () => null, createUser: async () => null, findUserById: async () => null },
      requireAuthMiddleware: mockRequireAuth,
    });

    const goalsRouter = createGoalsRouter({
      goalRepository: mockGoalRepo,
      resolveWorkspace,
      requireAuthMiddleware: mockRequireAuth,
    });

    const calendarRouter = createCalendarRouter({
      calendarService: mockCalendarService,
      resolveWorkspace,
      requireAuthMiddleware: mockRequireAuth,
    });

    app = createApp({ sessionMiddleware, authRouter, goalsRouter, calendarRouter });
  });

  it('supports Goals CRUD, /increment auto-completion, and strict workspace + user isolation', async () => {
    const agent = request.agent(app);
    const csrfRes = await agent.get('/api/auth/csrf');
    const csrfToken = csrfRes.body.csrfToken;

    // Create goal in Workspace A
    const createRes = await agent
      .post('/api/goals')
      .set('x-test-user-id', USER_A_ID)
      .set('x-workspace-id', WS_A_ID)
      .set('x-csrf-token', csrfToken)
      .send({
        title: 'Solve 50 Graph Problems',
        periodType: 'month',
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 2,
        currentValue: 1,
        unit: 'problems',
      });

    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.status, 'active');
    const goalId = createRes.body.id;

    // List with month filter
    const listRes = await agent
      .get('/api/goals?month=2026-12')
      .set('x-test-user-id', USER_A_ID)
      .set('x-workspace-id', WS_A_ID);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.goals.length, 1);

    // Increment +1 -> reaches 2/2 and auto-marks completed
    const incRes = await agent
      .post(`/api/goals/${goalId}/increment`)
      .set('x-test-user-id', USER_A_ID)
      .set('x-workspace-id', WS_A_ID)
      .set('x-csrf-token', csrfToken)
      .send({ delta: 1 });
    assert.equal(incRes.status, 200);
    assert.equal(incRes.body.currentValue, 2);
    assert.equal(incRes.body.status, 'completed');

    // Workspace B isolation: User A cannot see or increment WS_A goal from WS_B
    const wsBList = await agent
      .get('/api/goals?month=2026-12')
      .set('x-test-user-id', USER_A_ID)
      .set('x-workspace-id', WS_B_ID);
    assert.equal(wsBList.body.goals.length, 0);

    // User B isolation: User B cannot increment or delete User A's goal
    const userBInc = await agent
      .post(`/api/goals/${goalId}/increment`)
      .set('x-test-user-id', USER_B_ID)
      .set('x-workspace-id', WS_A_ID)
      .set('x-csrf-token', csrfToken)
      .send({ delta: 1 });
    assert.equal(userBInc.status, 404);

    // Delete goal
    const delRes = await agent
      .delete(`/api/goals/${goalId}`)
      .set('x-test-user-id', USER_A_ID)
      .set('x-workspace-id', WS_A_ID)
      .set('x-csrf-token', csrfToken);
    assert.equal(delRes.status, 204);
  });

  it('aggregates Calendar range and day agenda endpoints', async () => {
    const agent = request.agent(app);
    const csrfRes = await agent.get('/api/auth/csrf');
    const csrfToken = csrfRes.body.csrfToken;

    await agent
      .post('/api/goals')
      .set('x-test-user-id', USER_A_ID)
      .set('x-workspace-id', WS_A_ID)
      .set('x-csrf-token', csrfToken)
      .send({
        title: 'Finish System Design Primer',
        periodType: 'month',
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 10,
      });

    const rangeRes = await agent
      .get('/api/calendar/range?start=2026-12-01&end=2026-12-31')
      .set('x-test-user-id', USER_A_ID)
      .set('x-workspace-id', WS_A_ID);
    assert.equal(rangeRes.status, 200);
    assert.equal(rangeRes.body.days['2026-12-01'].habitsTotal, 2);
    assert.equal(rangeRes.body.goals.length, 1);

    const dayRes = await agent
      .get('/api/calendar/day?date=2026-12-30')
      .set('x-test-user-id', USER_A_ID)
      .set('x-workspace-id', WS_A_ID);
    assert.equal(dayRes.status, 200);
    assert.equal(dayRes.body.habits.length, 1);
    assert.equal(dayRes.body.revisions.length, 1);
    assert.equal(dayRes.body.goals.length, 1);
  });
});
