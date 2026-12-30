import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import TasksPage from "../pages/TasksPage.jsx";
import RevisionPage from "../pages/RevisionPage.jsx";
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

describe("Phase 1 Frontend: Discipline Habits & Spaced-Repetition Due Queue", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockGetCsrfToken.mockResolvedValue("test-csrf-token");
  });

  it("renders Today's Discipline habit card with streak, time slot, and +1 stepper", async () => {
    const user = userEvent.setup();

    vi.spyOn(notesService, "fetchTasks").mockResolvedValue({
      tasks: [],
      items: [],
      total: 0,
      limit: 20,
      offset: 0,
      hasMore: false,
    });

    vi.spyOn(notesService, "fetchTodayTasks").mockResolvedValue({
      date: "2026-12-29",
      habits: [
        {
          id: "hab-1",
          title: "Solve 2 DSA Problems",
          isRecurring: true,
          recurrenceRule: "daily",
          targetCount: 2,
          startTime: "06:00",
          endTime: "07:30",
          completedCount: 1,
          todayStatus: "pending",
          isDoneToday: false,
          streak: 5,
        },
      ],
      oneOffTasks: [],
      summary: { habitsTotal: 1, habitsDone: 0 },
    });

    const logSpy = vi.spyOn(notesService, "logTaskCompletion").mockResolvedValue({
      log: { id: "log-1", completedCount: 2, status: "done" },
    });

    render(
      <MemoryRouter initialEntries={["/tasks"]}>
        <Routes>
          <Route path="/tasks" element={<TasksPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Today's Discipline")).toBeInTheDocument();
    });

    expect(screen.getByText("Solve 2 DSA Problems")).toBeInTheDocument();
    expect(screen.getByText("5d streak")).toBeInTheDocument();
    expect(screen.getByText("06:00–07:30")).toBeInTheDocument();
    expect(screen.getByText("1/2")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "+1" }));

    await waitFor(() => {
      expect(logSpy).toHaveBeenCalledWith(
        "hab-1",
        expect.objectContaining({ completedCount: 2 }),
        "test-csrf-token"
      );
    });
  });

  it("renders Due Today revision queue with one-tap review chips and +3d default pill", async () => {
    const user = userEvent.setup();

    vi.spyOn(notesService, "fetchRevisionItems").mockResolvedValue({
      revisionItems: [],
      items: [],
      total: 0,
      limit: 20,
      offset: 0,
      hasMore: false,
    });
    vi.spyOn(notesService, "fetchDoubts").mockResolvedValue({
      doubts: [],
      total: 0,
      has_more: false,
    });
    vi.spyOn(notesService, "fetchDueRevisionItems").mockResolvedValue({
      date: "2026-12-29",
      items: [
        {
          id: "rev-1",
          title: "Binary Search on Answer",
          subject: "DSA",
          status: "pending",
          intervalDays: 3,
          nextReviewAt: "2026-12-29",
          reviewCount: 1,
        },
      ],
      total: 1,
    });

    const reviewSpy = vi.spyOn(notesService, "reviewRevisionItem").mockResolvedValue({
      id: "rev-1",
      status: "pending",
      reviewCount: 2,
      nextReviewAt: "2027-01-05",
    });

    render(
      <MemoryRouter initialEntries={["/revision"]}>
        <Routes>
          <Route path="/revision" element={<RevisionPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Due Today")).toBeInTheDocument();
    });

    expect(screen.getByText("Binary Search on Answer")).toBeInTheDocument();
    expect(screen.getByText("Reviewed 1×")).toBeInTheDocument();

    // Tap +7d review chip
    const plus7Buttons = screen.getAllByRole("button", { name: "+7d" });
    await user.click(plus7Buttons[0]);

    await waitFor(() => {
      expect(reviewSpy).toHaveBeenCalledWith(
        "rev-1",
        expect.objectContaining({ nextIntervalDays: 7, mastered: false }),
        "test-csrf-token"
      );
    });
  });
});
