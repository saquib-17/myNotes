import {
  Navigate,
  createBrowserRouter,
  createMemoryRouter,
} from "react-router-dom";
import ProtectedRoute from "../components/ProtectedRoute.jsx";
import AppLayout from "../layouts/AppLayout.jsx";
import LoginWithSuccessNotice from "../components/LoginWithSuccessNotice.jsx";
import RegisterPage from "../pages/RegisterPage.jsx";
import DashboardPage from "../pages/DashboardPage.jsx";
import NotesPage from "../pages/NotesPage.jsx";
import NoteEditorPage from "../pages/NoteEditorPage.jsx";
import QuestionsPage from "../pages/QuestionsPage.jsx";
import DocumentsPage from "../pages/DocumentsPage.jsx";
import TasksPage from "../pages/TasksPage.jsx";
import InboxPage from "../pages/InboxPage.jsx";
import WorkspacesPage from "../pages/WorkspacesPage.jsx";
import RevisionPage from "../pages/RevisionPage.jsx";
import JournalPage from "../pages/JournalPage.jsx";
import SearchPage from "../pages/SearchPage.jsx";
import SettingsPage from "../pages/SettingsPage.jsx";
import TrashPage from "../pages/TrashPage.jsx";
import CollectionNotesPage from "../pages/CollectionNotesPage.jsx";
import TagNotesPage from "../pages/TagNotesPage.jsx";
import CalendarPage from "../pages/CalendarPage.jsx";
import GoalsPage from "../pages/GoalsPage.jsx";
import BudgetPage from "../pages/BudgetPage.jsx";
import NotFoundPage from "../pages/NotFoundPage.jsx";

/**
 * Route objects configuration for Data Routers (createBrowserRouter / createMemoryRouter).
 */
export const appRoutes = [
  {
    path: "/login",
    element: <LoginWithSuccessNotice />,
  },
  {
    path: "/register",
    element: <RegisterPage />,
  },
  {
    element: (
      <ProtectedRoute>
        <AppLayout />
      </ProtectedRoute>
    ),
    children: [
      { index: true, element: <Navigate to="/dashboard" replace /> },
      { path: "dashboard", element: <DashboardPage /> },
      { path: "notes", element: <NotesPage /> },
      { path: "notes/:noteId", element: <NoteEditorPage /> },
      { path: "collections/:collectionId", element: <CollectionNotesPage /> },
      { path: "tags/:tagId", element: <TagNotesPage /> },
      { path: "trash", element: <TrashPage /> },
      { path: "questions", element: <QuestionsPage /> },
      { path: "documents", element: <DocumentsPage /> },
      { path: "tasks", element: <TasksPage /> },
      { path: "inbox", element: <InboxPage /> },
      { path: "calendar", element: <CalendarPage /> },
      { path: "goals", element: <GoalsPage /> },
      { path: "budget", element: <BudgetPage /> },
      { path: "workspaces", element: <WorkspacesPage /> },
      { path: "revision", element: <RevisionPage /> },
      { path: "journal", element: <JournalPage /> },
      { path: "search", element: <SearchPage /> },
      { path: "settings", element: <SettingsPage /> },
    ],
  },
  {
    path: "*",
    element: <NotFoundPage />,
  },
];

let defaultRouter = null;

export function getAppRouter() {
  if (!defaultRouter) {
    defaultRouter = createBrowserRouter(appRoutes);
  }
  return defaultRouter;
}

export function createAppRouter(routes = appRoutes, options = {}) {
  if (options.initialEntries) {
    return createMemoryRouter(routes, options);
  }
  return createBrowserRouter(routes, options);
}

