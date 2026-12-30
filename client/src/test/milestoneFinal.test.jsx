import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import CalendarPage from "../pages/CalendarPage.jsx";
import BudgetPage from "../pages/BudgetPage.jsx";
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

describe("Final Milestone Frontend: Calendar Events & BudgetPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockGetCsrfToken.mockResolvedValue("test-csrf-token");
  });

  it("allows adding a calendar event (e.g. Birthday with yearly repeat) from CalendarPage", async () => {
    const user = userEvent.setup();

    vi.spyOn(notesService, "fetchCalendarRange").mockResolvedValue({
      start: "2026-12-01",
      end: "2026-12-31",
      days: {},
      goals: [],
      events: [],
    });

    vi.spyOn(notesService, "fetchCalendarDay").mockResolvedValue({
      date: "2026-12-30",
      habits: [],
      oneOffTasks: [],
      revisions: [],
      goals: [],
      events: [],
      summary: {},
    });

    const createEventSpy = vi.spyOn(notesService, "createCalendarEvent").mockResolvedValue({
      id: "ev-1",
      title: "Mom Birthday",
      eventDate: "2026-12-30",
      category: "birthday",
      isYearly: true,
    });

    render(
      <MemoryRouter initialEntries={["/calendar"]}>
        <Routes>
          <Route path="/calendar" element={<CalendarPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "+ Add" })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "+ Add" }));
    await user.type(screen.getByLabelText("Title"), "Mom Birthday");
    await user.click(screen.getByRole("button", { name: "Birthday" }));
    await user.click(screen.getByRole("button", { name: "Save Event" }));

    await waitFor(() => {
      expect(createEventSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Mom Birthday",
          category: "birthday",
          isYearly: true,
        }),
        "test-csrf-token"
      );
    });
  });

  it("renders BudgetPage summary and logs a new expense", async () => {
    const user = userEvent.setup();

    vi.spyOn(notesService, "fetchBudgetSummary").mockResolvedValue({
      month: "2026-12",
      today: "2026-12-30",
      totalLimit: 5000,
      currency: "INR",
      actualSpent: 1000,
      plannedTotal: 200,
      remaining: 4000,
      todaySpent: 150,
      daysLeft: 2,
      dailySafeSpend: 2000,
      byCategory: [],
    });

    vi.spyOn(notesService, "fetchExpenses").mockResolvedValue({
      expenses: [],
      total: 0,
    });

    const createExpSpy = vi.spyOn(notesService, "createExpense").mockResolvedValue({
      id: "exp-1",
      expenseDate: "2026-12-30",
      amount: 120,
      category: "Travel",
      entryType: "actual",
      note: "Auto",
    });

    render(
      <MemoryRouter initialEntries={["/budget"]}>
        <Routes>
          <Route path="/budget" element={<BudgetPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Daily Safe Spend")).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText("Expense amount"), "120");
    await user.click(screen.getByRole("button", { name: "Travel" }));
    await user.type(screen.getByLabelText("Expense note"), "Auto");
    await user.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() => {
      expect(createExpSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 120,
          category: "Travel",
          entryType: "actual",
          note: "Auto",
        }),
        "test-csrf-token"
      );
    });
  });
});
