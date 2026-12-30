import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import session from 'express-session';
import healthRoutes from './routes/health.routes.js';
import readyRoutes, { createReadyRouter } from './routes/ready.routes.js';
import authRoutes from './routes/auth.routes.js';
import notesRoutes from './routes/notes.routes.js';
import collectionsRoutes from './routes/collections.routes.js';
import tagsRoutes from './routes/tags.routes.js';
import tasksRoutes from './routes/tasks.routes.js';
import questionsRoutes from './routes/questions.routes.js';
import documentsRoutes from './routes/documents.routes.js';
import revisionItemsRoutes from './routes/revisionItems.routes.js';
import doubtsRoutes from './routes/doubts.routes.js';
import journalRoutes from './routes/journal.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import workspacesRoutes from './routes/workspaces.routes.js';
import searchRoutes from './routes/search.routes.js';
import profileRoutes from './routes/profile.routes.js';
import goalsRoutes from './routes/goals.routes.js';
import calendarRoutes from './routes/calendar.routes.js';
import budgetRoutes from './routes/budget.routes.js';
import { getSessionOptions } from './config/session.config.js';
import { getSessionStore } from './auth/sessionStore.js';

// Load environment variables from .env file if present
dotenv.config();

let defaultSessionMiddleware = null;

function getDefaultSessionMiddleware() {
  if (!defaultSessionMiddleware) {
    const store = getSessionStore();
    const sessionOptions = getSessionOptions({ store });
    defaultSessionMiddleware = session(sessionOptions);
  }
  return defaultSessionMiddleware;
}

/**
 * Creates and configures the Express application.
 * Accepts optional dependencies for test isolation.
 *
 * @param {object} [options]
 * @param {() => Promise<boolean>} [options.checkReadiness] - Injected database readiness checker
 * @param {import('express').RequestHandler} [options.sessionMiddleware] - Custom or in-memory session middleware
 * @param {import('express').Router} [options.authRouter] - Injected authentication router
 * @param {import('express').Router} [options.notesRouter] - Injected notes router
 * @param {import('express').Router} [options.collectionsRouter] - Injected collections router
 * @param {import('express').Router} [options.tagsRouter] - Injected tags router
 * @param {import('express').Router} [options.tasksRouter] - Injected tasks router
 * @param {import('express').Router} [options.questionsRouter] - Injected questions router
 * @param {import('express').Router} [options.documentsRouter] - Injected documents router
 * @param {import('express').Router} [options.revisionItemsRouter] - Injected revision items router
 * @param {import('express').Router} [options.doubtsRouter] - Injected doubts router
 * @param {import('express').Router} [options.journalRouter] - Injected journal router
 * @param {import('express').Router} [options.dashboardRouter] - Injected dashboard router
 * @returns {express.Express}
 */
export function createApp({
  checkReadiness,
  sessionMiddleware,
  authRouter,
  notesRouter,
  collectionsRouter,
  tagsRouter,
  tasksRouter,
  questionsRouter,
  documentsRouter,
  revisionItemsRouter,
  doubtsRouter,
  journalRouter,
  dashboardRouter,
  workspacesRouter,
  searchRouter,
  profileRouter,
  goalsRouter,
  calendarRouter,
  budgetRouter,
} = {}) {
  const app = express();
  app.set('trust proxy', 1);

  // Security: Restrict CORS to known client origins rather than permissive wildcards
  const allowedOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
  app.use(cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (such as same-origin proxy, curl, or mobile apps)
      if (!origin || origin === allowedOrigin) {
        callback(null, true);
      } else {
        const corsError = new Error('Blocked by CORS policy');
        corsError.name = 'Forbidden';
        corsError.status = 403;
        callback(corsError);
      }
    },
    credentials: true,
  }));

  // Request parsing bounded at 512 KiB to accommodate rich-text note documents
  app.use(express.json({ limit: '512kb' }));

  // Process Health and Database Readiness Endpoints
  // Mounted BEFORE session middleware so health checks never instantiate sessions or cookies
  app.use('/api/health', healthRoutes);
  app.use(
    '/api/ready',
    checkReadiness ? createReadyRouter({ checkReadiness }) : readyRoutes
  );

  // Authentication, Private Notes, Collections, Tags, Tasks, and Questions routes with scoped session middleware
  const resolvedSessionMiddleware =
    sessionMiddleware !== undefined
      ? sessionMiddleware
      : (req, res, next) => getDefaultSessionMiddleware()(req, res, next);

  if (resolvedSessionMiddleware) {
    app.use('/api/auth', resolvedSessionMiddleware, authRouter || authRoutes);
    app.use('/api/notes', resolvedSessionMiddleware, notesRouter || notesRoutes);
    app.use('/api/collections', resolvedSessionMiddleware, collectionsRouter || collectionsRoutes);
    app.use('/api/tags', resolvedSessionMiddleware, tagsRouter || tagsRoutes);
    app.use('/api/tasks', resolvedSessionMiddleware, tasksRouter || tasksRoutes);
    app.use('/api/questions', resolvedSessionMiddleware, questionsRouter || questionsRoutes);
    app.use('/api/documents', resolvedSessionMiddleware, documentsRouter || documentsRoutes);
    app.use('/api/revision-items', resolvedSessionMiddleware, revisionItemsRouter || revisionItemsRoutes);
    app.use('/api/revision', resolvedSessionMiddleware, revisionItemsRouter || revisionItemsRoutes);
    app.use('/api/doubts', resolvedSessionMiddleware, doubtsRouter || doubtsRoutes);
    app.use('/api/journal', resolvedSessionMiddleware, journalRouter || journalRoutes);
    app.use('/api/dashboard', resolvedSessionMiddleware, dashboardRouter || dashboardRoutes);
    app.use('/api/workspaces', resolvedSessionMiddleware, workspacesRouter || workspacesRoutes);
    app.use('/api/search', resolvedSessionMiddleware, searchRouter || searchRoutes);
    app.use('/api/profile', resolvedSessionMiddleware, profileRouter || profileRoutes);
    app.use('/api/goals', resolvedSessionMiddleware, goalsRouter || goalsRoutes);
    app.use('/api/calendar', resolvedSessionMiddleware, calendarRouter || calendarRoutes);
    app.use('/api/budget', resolvedSessionMiddleware, budgetRouter || budgetRoutes);
  } else {
    app.use('/api/auth', authRouter || authRoutes);
    app.use('/api/notes', notesRouter || notesRoutes);
    app.use('/api/collections', collectionsRouter || collectionsRoutes);
    app.use('/api/tags', tagsRouter || tagsRoutes);
    app.use('/api/tasks', tasksRouter || tasksRoutes);
    app.use('/api/questions', questionsRouter || questionsRoutes);
    app.use('/api/documents', documentsRouter || documentsRoutes);
    app.use('/api/revision-items', revisionItemsRouter || revisionItemsRoutes);
    app.use('/api/revision', revisionItemsRouter || revisionItemsRoutes);
    app.use('/api/doubts', doubtsRouter || doubtsRoutes);
    app.use('/api/journal', journalRouter || journalRoutes);
    app.use('/api/dashboard', dashboardRouter || dashboardRoutes);
    app.use('/api/workspaces', workspacesRouter || workspacesRoutes);
    app.use('/api/search', searchRouter || searchRoutes);
    app.use('/api/profile', profileRouter || profileRoutes);
    app.use('/api/goals', goalsRouter || goalsRoutes);
    app.use('/api/calendar', calendarRouter || calendarRoutes);
    app.use('/api/budget', budgetRouter || budgetRoutes);
  }

  // Fallback for unknown API routes - returns structured JSON 404
  app.all('/api/*', (req, res) => {
    res.status(404).json({
      error: 'Not Found',
      message: `API endpoint '${req.method} ${req.originalUrl}' not found`,
    });
  });

  // Centralized error-handling middleware
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const isProduction = process.env.NODE_ENV === 'production';
    const statusCode = err.type === 'entity.too.large' ? 413 : (err.status || err.statusCode || 500);

    // Log on server for diagnostics (suppress during automated test runs)
    if (process.env.NODE_ENV !== 'test') {
      console.error(`[Server Error] ${err.name || 'Error'}: ${err.message}`);
    }

    const isPayloadTooLarge = statusCode === 413 || err.type === 'entity.too.large';

    res.status(statusCode).json({
      error: isPayloadTooLarge ? 'PayloadTooLarge' : (err.name || 'InternalServerError'),
      message: isPayloadTooLarge
        ? 'Request payload exceeds the maximum allowed size.'
        : (isProduction && statusCode === 500
          ? 'An unexpected error occurred on the server.'
          : err.message || 'Internal Server Error'),
      ...(isProduction ? {} : { stack: err.stack }),
    });
  });

  return app;
}

const defaultApp = createApp();
export default defaultApp;
