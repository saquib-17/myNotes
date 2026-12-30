import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import session from 'express-session';
import { createApp } from '../src/app.js';
import { createAuthRouter } from '../src/routes/auth.routes.js';
import { createCalendarRouter } from '../src/routes/calendar.routes.js';
import { createBudgetRouter } from '../src/routes/budget.routes.js';
import * as eventRepo from '../src/calendar/calendarEventRepository.js';
import * as budgetRepo from '../src/budget/budgetRepository.js';

describe('Final Milestone: Calendar Events & Budget Backend Tests', () => {
  const USER_A_ID = '11111111-1111-4111-8111-111111111111';
  const USER_B_ID = '22222222-2222-4222-8222-222222222222';
  const WS_A_ID = '00000000-0000-4000-8000-000000000001';
  const WS_B_ID = '00000000-0000-4000-8000-000000000002';

  describe('1. Pure Budget Summary Math', () => {
    it('calculates remaining, todaySpent, plannedTotal, and dailySafeSpend accurately', () => {
      const summary = budgetRepo.computeBudgetSummary({
        budgetRow: { total_limit: '5000', currency: 'INR', category_limits: { Food: 2000 } },
        expenseRows: [
          { expense_date: '2026-12-20', amount: '1200', category: 'Food', entry_type: 'actual' },
          { expense_date: '2026-12-30', amount: '300', category: 'Travel', entry_type: 'actual' },
          { expense_date: '2026-12-31', amount: '500', category: 'Shopping', entry_type: 'planned' },
        ],
        month: '2026-12',
        today: '2026-12-30',
      });

      assert.equal(summary.totalLimit, 5000);
      assert.equal(summary.actualSpent, 1500);
      assert.equal(summary.plannedTotal, 500);
      assert.equal(summary.remaining, 3500);
      assert.equal(summary.todaySpent, 300);
      assert.equal(summary.daysLeft, 2); // Dec 30 and Dec 31
      assert.equal(summary.dailySafeSpend, 1750);
    });
  });

  describe('2. Calendar Events & Budget REST APIs + Isolation', () => {
    let app;
    let mockEvents;
    let mockBudgets;
    let mockExpenses;

    beforeEach(() => {
      mockEvents = new Map();
      mockBudgets = new Map();
      mockExpenses = new Map();
      let evCounter = 1;
      let expCounter = 1;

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

      const resolveWorkspace = async (req) => req.headers['x-workspace-id'] || WS_A_ID;

      const mockEventRepo = {
        ...eventRepo,
        async createCalendarEvent({ userId, workspaceId, title, eventDate, startTime = null, category = 'event', note = null, isYearly = false }) {
          const validTitle = eventRepo.validateEventTitle(title);
          const validDate = eventRepo.validateEventDate(eventDate);
          const validCategory = eventRepo.validateEventCategory(category);
          const id = `30000000-0000-4000-8000-${String(evCounter++).padStart(12, '0')}`;
          const ev = {
            id,
            userId,
            workspaceId,
            title: validTitle,
            eventDate: validDate,
            startTime: eventRepo.validateEventStartTime(startTime),
            category: validCategory,
            note: eventRepo.validateEventNote(note),
            isYearly: Boolean(isYearly),
          };
          mockEvents.set(id, ev);
          return ev;
        },
        async updateCalendarEvent({ id, userId, workspaceId, ...updates }) {
          const existing = mockEvents.get(id);
          if (!existing || existing.userId !== userId || existing.workspaceId !== workspaceId) return null;
          const updated = { ...existing, ...Object.fromEntries(Object.entries(updates).filter(([, v]) => v !== undefined)) };
          mockEvents.set(id, updated);
          return updated;
        },
        async deleteCalendarEvent({ id, userId, workspaceId }) {
          const existing = mockEvents.get(id);
          if (!existing || existing.userId !== userId || existing.workspaceId !== workspaceId) return false;
          mockEvents.delete(id);
          return true;
        },
      };

      const mockCalendarService = {
        async getCalendarRange({ userId, workspaceId, start, end }) {
          const events = Array.from(mockEvents.values()).filter(
            (e) =>
              e.userId === userId &&
              e.workspaceId === workspaceId &&
              (e.isYearly || (e.eventDate >= start && e.eventDate <= end))
          );
          return { start, end, days: {}, goals: [], events };
        },
        async getCalendarDay({ userId, workspaceId, date }) {
          const mmdd = date.slice(5, 10);
          const events = Array.from(mockEvents.values()).filter(
            (e) =>
              e.userId === userId &&
              e.workspaceId === workspaceId &&
              ((!e.isYearly && e.eventDate === date) || (e.isYearly && e.eventDate.slice(5, 10) === mmdd))
          );
          return { date, habits: [], oneOffTasks: [], revisions: [], goals: [], events, summary: { eventsCount: events.length } };
        },
      };

      const mockBudgetRepo = {
        ...budgetRepo,
        async upsertBudget({ userId, workspaceId, month, totalLimit, currency = 'INR', categoryLimits = {} }) {
          const key = `${userId}:${workspaceId}:${month}`;
          const row = { id: 'b-1', userId, workspaceId, month, totalLimit: Number(totalLimit), currency, categoryLimits };
          mockBudgets.set(key, row);
          return row;
        },
        async getBudgetSummary({ userId, workspaceId, month, today }) {
          const budgetRow = mockBudgets.get(`${userId}:${workspaceId}:${month}`) || null;
          const expenseRows = Array.from(mockExpenses.values()).filter(
            (e) => e.userId === userId && e.workspaceId === workspaceId && e.expenseDate.startsWith(month)
          );
          return budgetRepo.computeBudgetSummary({ budgetRow, expenseRows, month, today });
        },
        async findExpenses({ userId, workspaceId, month, entryType }) {
          let expenses = Array.from(mockExpenses.values()).filter(
            (e) => e.userId === userId && e.workspaceId === workspaceId && e.expenseDate.startsWith(month)
          );
          if (entryType) expenses = expenses.filter((e) => e.entryType === entryType);
          return { expenses, total: expenses.length };
        },
        async createExpense({ userId, workspaceId, expenseDate, amount, category = 'General', entryType = 'actual', note = null }) {
          const id = `40000000-0000-4000-8000-${String(expCounter++).padStart(12, '0')}`;
          const row = {
            id,
            userId,
            workspaceId,
            expenseDate: budgetRepo.validateDateString(expenseDate, 'expenseDate'),
            amount: budgetRepo.validateAmount(amount),
            category: budgetRepo.validateCategory(category),
            entryType: budgetRepo.validateEntryType(entryType),
            note: budgetRepo.validateNote(note),
          };
          mockExpenses.set(id, row);
          return row;
        },
        async updateExpense({ id, userId, workspaceId, ...updates }) {
          const existing = mockExpenses.get(id);
          if (!existing || existing.userId !== userId || existing.workspaceId !== workspaceId) return null;
          const updated = { ...existing, ...Object.fromEntries(Object.entries(updates).filter(([, v]) => v !== undefined)) };
          mockExpenses.set(id, updated);
          return updated;
        },
        async deleteExpense({ id, userId, workspaceId }) {
          const existing = mockExpenses.get(id);
          if (!existing || existing.userId !== userId || existing.workspaceId !== workspaceId) return false;
          mockExpenses.delete(id);
          return true;
        },
      };

      const sessionMiddleware = session({
        secret: 'test-secret-for-final-milestone-32-chars',
        resave: false,
        saveUninitialized: false,
      });

      const authRouter = createAuthRouter({
        authRepository: { findUserByEmail: async () => null, createUser: async () => null, findUserById: async () => null },
        requireAuthMiddleware: mockRequireAuth,
      });

      const calendarRouter = createCalendarRouter({
        calendarService: mockCalendarService,
        calendarEventRepository: mockEventRepo,
        resolveWorkspace,
        requireAuthMiddleware: mockRequireAuth,
      });

      const budgetRouter = createBudgetRouter({
        budgetRepository: mockBudgetRepo,
        resolveWorkspace,
        requireAuthMiddleware: mockRequireAuth,
      });

      app = createApp({ sessionMiddleware, authRouter, calendarRouter, budgetRouter });
    });

    it('supports Calendar Events CRUD, yearly birthday matching, and isolation', async () => {
      const agent = request.agent(app);
      const csrfRes = await agent.get('/api/auth/csrf');
      const csrfToken = csrfRes.body.csrfToken;

      const createRes = await agent
        .post('/api/calendar/events')
        .set('x-test-user-id', USER_A_ID)
        .set('x-workspace-id', WS_A_ID)
        .set('x-csrf-token', csrfToken)
        .send({
          title: 'Mom Birthday',
          eventDate: '2025-12-30',
          category: 'birthday',
          isYearly: true,
        });
      assert.equal(createRes.status, 201);
      const eventId = createRes.body.id;

      // Matches on 2026-12-30 because isYearly = true
      const dayRes = await agent
        .get('/api/calendar/day?date=2026-12-30')
        .set('x-test-user-id', USER_A_ID)
        .set('x-workspace-id', WS_A_ID);
      assert.equal(dayRes.status, 200);
      assert.equal(dayRes.body.events.length, 1);
      assert.equal(dayRes.body.events[0].title, 'Mom Birthday');

      // Workspace B cannot see or delete WS_A event
      const wsBDel = await agent
        .delete(`/api/calendar/events/${eventId}`)
        .set('x-test-user-id', USER_A_ID)
        .set('x-workspace-id', WS_B_ID)
        .set('x-csrf-token', csrfToken);
      assert.equal(wsBDel.status, 404);

      const delRes = await agent
        .delete(`/api/calendar/events/${eventId}`)
        .set('x-test-user-id', USER_A_ID)
        .set('x-workspace-id', WS_A_ID)
        .set('x-csrf-token', csrfToken);
      assert.equal(delRes.status, 204);
    });

    it('supports Budget upsert, Expenses CRUD, planned->actual conversion, and isolation', async () => {
      const agent = request.agent(app);
      const csrfRes = await agent.get('/api/auth/csrf');
      const csrfToken = csrfRes.body.csrfToken;

      const putBudget = await agent
        .put('/api/budget')
        .set('x-test-user-id', USER_A_ID)
        .set('x-workspace-id', WS_A_ID)
        .set('x-csrf-token', csrfToken)
        .send({ month: '2026-12', totalLimit: 4000, currency: 'INR' });
      assert.equal(putBudget.status, 200);

      const createExp = await agent
        .post('/api/budget/expenses')
        .set('x-test-user-id', USER_A_ID)
        .set('x-workspace-id', WS_A_ID)
        .set('x-csrf-token', csrfToken)
        .send({
          expenseDate: '2026-12-30',
          amount: 250,
          category: 'Food',
          entryType: 'planned',
          note: 'Lunch',
        });
      assert.equal(createExp.status, 201);
      const expId = createExp.body.id;

      // Convert planned -> actual
      const patchExp = await agent
        .patch(`/api/budget/expenses/${expId}`)
        .set('x-test-user-id', USER_A_ID)
        .set('x-workspace-id', WS_A_ID)
        .set('x-csrf-token', csrfToken)
        .send({ entryType: 'actual' });
      assert.equal(patchExp.status, 200);
      assert.equal(patchExp.body.entryType, 'actual');

      const summaryRes = await agent
        .get('/api/budget/summary?month=2026-12&today=2026-12-30')
        .set('x-test-user-id', USER_A_ID)
        .set('x-workspace-id', WS_A_ID);
      assert.equal(summaryRes.status, 200);
      assert.equal(summaryRes.body.actualSpent, 250);
      assert.equal(summaryRes.body.remaining, 3750);

      // User B cannot delete User A's expense
      const userBDel = await agent
        .delete(`/api/budget/expenses/${expId}`)
        .set('x-test-user-id', USER_B_ID)
        .set('x-workspace-id', WS_A_ID)
        .set('x-csrf-token', csrfToken);
      assert.equal(userBDel.status, 404);
    });
  });
});
