import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import DashboardPage from "../pages/DashboardPage.jsx";
import ProtectedRoute from "../components/ProtectedRoute.jsx";
import * as notesService from "../services/notes.service.js";

let mockIsAuthenticated = true;
let mockUser = { id: "user-123", email: "user@example.com", name: "Alex" };

vi.mock("../context/useAuth.js", () => ({
  useAuth: () => ({
    user: mockIsAuthenticated ? mockUser : null,
    isAuthenticated: mockIsAuthenticated,
    logout: vi.fn(),
  }),
}));

const MOCK_DASHBOARD_DATA = {
  date: "2026-10-28",
  user: {
    id: "user-123",
    email: "user@example.com",
    name: "Alex",
  },
  stats: {
    activeNotes: 12,
    pinnedNotes: 3,
    pendingTasks: 4,
    completedTasks: 8,
  },
  today: {
    journalSaved: true,
    dueTasks: [],
    overdueTasks: [],
  },
  focus: { tasks: [], doubts: [], revisionItems: [] },
  recent: {
    notes: [
      { id: "n1", title: "Concurrency Models in Node.js", pinned: true, updated_at: "2026-10-28T05:00:00Z" },
    ],
    questions: [],
    documents: [],
  },
};

const EMPTY_DASHBOARD_DATA = {
  date: "2026-10-28",
  user: {
    id: "user-123",
    email: "user@example.com",
    name: "Alex",
  },
  stats: { activeNotes: 0 },
  today: { journalSaved: false, dueTasks: [], overdueTasks: [] },
  focus: { tasks: [], doubts: [], revisionItems: [] },
  recent: { notes: [], questions: [], documents: [] },
};

function renderDashboardPage({ initialEntries = ["/dashboard"] } = {}) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <Routes>
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <DashboardPage />
            </ProtectedRoute>
          }
        />
        <Route path="/login" element={<div>Login Page Mock</div>} />
        <Route path="/notes" element={<div>Notes Page Mock</div>} />
        <Route path="/tasks" element={<div>Tasks Page Mock</div>} />
        <Route path="/revision" element={<div>Revision Page Mock</div>} />
        <Route path="/goals" element={<div>Goals Page Mock</div>} />
        <Route path="/calendar" element={<div>Calendar Page Mock</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe("Dashboard Overview Frontend Test Suite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsAuthenticated = true;
    mockUser = { id: "user-123", email: "user@example.com", name: "Alex" };
    vi.spyOn(notesService, "fetchTodayTasks").mockResolvedValue({
      summary: { habitsDone: 2, habitsTotal: 4 },
    });
    vi.spyOn(notesService, "fetchDueRevisionItems").mockResolvedValue({
      total: 3,
      items: [],
    });
    vi.spyOn(notesService, "fetchGoals").mockResolvedValue({
      goals: [
        { id: "g1", title: "Finish Chapter 5", currentValue: 3, targetValue: 5, unit: "sections" },
      ],
    });
  });

  it("redirects unauthenticated users to /login", async () => {
    mockIsAuthenticated = false;
    renderDashboardPage();

    await waitFor(() => {
      expect(screen.getByText("Login Page Mock")).toBeInTheDocument();
    });
  });

  it("renders welcoming greeting with explicit displayName and formatted date", async () => {
    vi.spyOn(notesService, "fetchDashboardOverview").mockResolvedValue(MOCK_DASHBOARD_DATA);
    renderDashboardPage();

    await waitFor(() => {
      expect(screen.getByText(/welcome back, alex/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/wednesday, october 28, 2026/i)).toBeInTheDocument();
  });

  it("never falls back to email prefix in greeting when displayName is missing or matches email prefix", async () => {
    mockUser = { id: "user-123", email: "saquiba070@gmail.com", name: "saquiba070" };
    vi.spyOn(notesService, "fetchDashboardOverview").mockResolvedValue({
      ...MOCK_DASHBOARD_DATA,
      user: { id: "user-123", email: "saquiba070@gmail.com", name: "saquiba070" },
    });

    renderDashboardPage();

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
    });
    expect(screen.queryByText(/saquiba070/i)).not.toBeInTheDocument();
  });

  it("renders concise quick action links (+ Note, + Task, + Revision)", async () => {
    vi.spyOn(notesService, "fetchDashboardOverview").mockResolvedValue(MOCK_DASHBOARD_DATA);
    renderDashboardPage();

    await waitFor(() => {
      expect(screen.getByRole("link", { name: "+ Note" })).toHaveAttribute("href", "/notes");
    });
    expect(screen.getByRole("link", { name: "+ Task" })).toHaveAttribute("href", "/tasks");
    expect(screen.getByRole("link", { name: "+ Revision" })).toHaveAttribute("href", "/revision");
  });

  it("renders Today's Discipline, Due for Revision, Active Monthly Goals, and Recent Notes", async () => {
    vi.spyOn(notesService, "fetchDashboardOverview").mockResolvedValue(MOCK_DASHBOARD_DATA);
    renderDashboardPage();

    await waitFor(() => {
      expect(screen.getByText("2/4 done")).toBeInTheDocument();
    });
    expect(screen.getByText("3 items due")).toBeInTheDocument();
    expect(screen.getByText("Finish Chapter 5")).toBeInTheDocument();
    expect(screen.getAllByText("Concurrency Models in Node.js").length).toBeGreaterThanOrEqual(1);
  });

  it("renders graceful empty states when user has no active items", async () => {
    vi.spyOn(notesService, "fetchDashboardOverview").mockResolvedValue(EMPTY_DASHBOARD_DATA);
    vi.spyOn(notesService, "fetchTodayTasks").mockResolvedValue({ summary: { habitsDone: 0, habitsTotal: 0 } });
    vi.spyOn(notesService, "fetchDueRevisionItems").mockResolvedValue({ total: 0, items: [] });
    vi.spyOn(notesService, "fetchGoals").mockResolvedValue({ goals: [] });

    renderDashboardPage();

    await waitFor(() => {
      expect(screen.getByText(/no active notes yet/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/no active goals this month/i)).toBeInTheDocument();
  });

  it("displays error banner and refetches when user clicks retry", async () => {
    const fetchSpy = vi.spyOn(notesService, "fetchDashboardOverview")
      .mockRejectedValueOnce(new Error("Database connection timed out."))
      .mockResolvedValueOnce(MOCK_DASHBOARD_DATA);

    renderDashboardPage();

    const alertEl = await screen.findByTestId("dashboard-error-banner");
    expect(alertEl).toHaveTextContent("Database connection timed out.");

    const retryBtn = within(alertEl).getByRole("button", { name: /retry/i });
    await userEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByText(/welcome back, alex/i)).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
