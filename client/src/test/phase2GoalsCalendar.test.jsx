import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import GoalsPage from "../pages/GoalsPage.jsx";
import CalendarPage from "../pages/CalendarPage.jsx";
import * as notesService from "../services/notes.service.js";

const mockGetCsrfToken = vi.fn().mockResolvedValue("test-csrf-token");

vi.mock("../context/useAuth.js", () => ({
  useAuth: () => ({
    user: { id: "user-123", email: "user@example.com" },
    isAuthenticated: true,
    getCsrfToken: mockGetCsrfToken,
    logout: vi.fn(),
  }),
}));

describe("Phase 2 Frontend: GoalsPage & CalendarPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockGetCsrfToken.mockResolvedValue("test-csrf-token");
  });

  it("renders GoalsPage and updates progress when clicking +1", async () => {
    const user = userEvent.setup();

    vi.spyOn(notesService, "fetchGoals").mockResolvedValue({
      goals: [
        {
          id: "goal-1",
          title: "Solve 50 Graph Problems",
          description: "Focus on BFS, DFS, and Dijkstra",
          periodType: "month",
          periodStart: "2026-12-01",
          periodEnd: "2026-12-31",
          targetValue: 50,
          currentValue: 10,
          unit: "problems",
          status: "active",
        },
      ],
      total: 1,
    });

    const incSpy = vi.spyOn(notesService, "incrementGoal").mockResolvedValue({
      id: "goal-1",
      title: "Solve 50 Graph Problems",
      description: "Focus on BFS, DFS, and Dijkstra",
      periodType: "month",
      periodStart: "2026-12-01",
      periodEnd: "2026-12-31",
      targetValue: 50,
      currentValue: 11,
      unit: "problems",
      status: "active",
    });

    render(
      <MemoryRouter initialEntries={["/goals"]}>
        <Routes>
          <Route path="/goals" element={<GoalsPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Solve 50 Graph Problems")).toBeInTheDocument();
    });

    expect(screen.getByText("10 / 50 problems")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Increment Solve 50 Graph Problems" }));

    await waitFor(() => {
      expect(incSpy).toHaveBeenCalledWith("goal-1", { delta: 1 }, "test-csrf-token");
      expect(screen.getByText("11 / 50 problems")).toBeInTheDocument();
    });
  });

  it("renders CalendarPage, switches dates, and displays day agenda", async () => {
    const user = userEvent.setup();

    vi.spyOn(notesService, "fetchCalendarRange").mockResolvedValue({
      start: "2026-12-01",
      end: "2026-12-31",
      days: {
        "2026-12-15": {
          date: "2026-12-15",
          habitsDone: 1,
          habitsTotal: 2,
          tasksDue: 1,
          tasksDone: 0,
          revisionsDue: 1,
        },
      },
      goals: [
        { id: "g1", title: "Finish System Design", currentValue: 3, targetValue: 10, status: "active" },
      ],
    });

    const daySpy = vi.spyOn(notesService, "fetchCalendarDay").mockImplementation(async (date) => ({
      date,
      habits: [
        { id: "h1", title: `Habit for ${date}`, targetCount: 1, completedCount: 0, isDoneToday: false, startTime: "06:00", endTime: "07:00" },
      ],
      oneOffTasks: [{ id: "t1", title: `Task on ${date}`, status: "pending" }],
      revisions: [{ id: "r1", title: `Revision on ${date}`, subject: "DSA" }],
      goals: [{ id: "g1", title: "Finish System Design", currentValue: 3, targetValue: 10, status: "active" }],
      summary: { habitsTotal: 1, habitsDone: 0, revisionsDue: 1 },
    }));

    render(
      <MemoryRouter initialEntries={["/calendar"]}>
        <Routes>
          <Route path="/calendar" element={<CalendarPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Finish System Design")).toBeInTheDocument();
      expect(daySpy).toHaveBeenCalled();
    });

    // Click day 15 in the month grid
    const day15Button = screen.getAllByRole("button").find((btn) => btn.textContent?.startsWith("15"));
    expect(day15Button).toBeTruthy();
    await user.click(day15Button);

    await waitFor(() => {
      expect(screen.getByText(/Habit for .*15/)).toBeInTheDocument();
      expect(screen.getByText(/Task on .*15/)).toBeInTheDocument();
      expect(screen.getByText(/Revision on .*15/)).toBeInTheDocument();
    });
  });
});
