import { useState, useEffect, useCallback } from "react";
import { useAuth } from "../context/useAuth.js";
import {
  fetchGoals,
  createGoal,
  updateGoal,
  incrementGoal,
  deleteGoal,
} from "../services/notes.service.js";
import EmptyState from "../components/EmptyState.jsx";

function getCurrentMonthString() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function shiftMonth(monthStr, deltaMonths) {
  const [y, m] = monthStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

function getMonthBounds(monthStr) {
  const [y, m] = monthStr.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    start: `${monthStr}-01`,
    end: `${monthStr}-${String(lastDay).padStart(2, "0")}`,
  };
}

function formatMonthLabel(monthStr) {
  const [y, m] = monthStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 1));
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

export default function GoalsPage() {
  const { getCsrfToken } = useAuth();
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthString);
  const [goals, setGoals] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [operationError, setOperationError] = useState(null);
  const [busyGoalIds, setBusyGoalIds] = useState(() => new Set());

  // Create / Edit Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingGoal, setEditingGoal] = useState(null);
  const [formTitle, setFormTitle] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formMonth, setFormMonth] = useState(getCurrentMonthString);
  const [formTarget, setFormTarget] = useState(10);
  const [formUnit, setFormUnit] = useState("problems");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);

  const loadGoals = useCallback(
    async (signal) => {
      setIsLoading(true);
      setError(null);
      try {
        const data = await fetchGoals({ month: selectedMonth }, signal);
        if (!signal?.aborted) {
          setGoals(data.goals || []);
        }
      } catch (err) {
        if (err.name === "AbortError" || signal?.aborted) return;
        setError(err?.message || "Failed to load goals.");
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [selectedMonth]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadGoals(controller.signal);
    return () => controller.abort();
  }, [loadGoals]);

  const openCreateModal = () => {
    setEditingGoal(null);
    setFormTitle("");
    setFormDescription("");
    setFormMonth(selectedMonth);
    setFormTarget(10);
    setFormUnit("");
    setFormError(null);
    setShowModal(true);
  };

  const openEditModal = (goal) => {
    setEditingGoal(goal);
    setFormTitle(goal.title || "");
    setFormDescription(goal.description || "");
    setFormMonth((goal.periodStart || selectedMonth).slice(0, 7));
    setFormTarget(goal.targetValue || 1);
    setFormUnit(goal.unit || "");
    setFormError(null);
    setShowModal(true);
  };

  const handleSaveModal = async (e) => {
    e.preventDefault();
    const trimmed = formTitle.trim();
    if (!trimmed) {
      setFormError("Goal title is required.");
      return;
    }
    const targetVal = Math.max(1, parseInt(formTarget, 10) || 1);
    const bounds = getMonthBounds(formMonth);

    setIsSubmitting(true);
    setFormError(null);
    try {
      const csrf = await getCsrfToken();
      if (editingGoal) {
        await updateGoal(
          editingGoal.id,
          {
            title: trimmed,
            description: formDescription.trim() || null,
            periodType: "month",
            periodStart: bounds.start,
            periodEnd: bounds.end,
            targetValue: targetVal,
            unit: formUnit.trim() || null,
          },
          csrf
        );
      } else {
        await createGoal(
          {
            title: trimmed,
            description: formDescription.trim() || null,
            periodType: "month",
            periodStart: bounds.start,
            periodEnd: bounds.end,
            targetValue: targetVal,
            unit: formUnit.trim() || null,
          },
          csrf
        );
      }
      setShowModal(false);
      await loadGoals();
    } catch (err) {
      setFormError(err?.message || "Failed to save goal.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleIncrement = async (goal, delta) => {
    if (busyGoalIds.has(goal.id)) return;
    setBusyGoalIds((prev) => new Set(prev).add(goal.id));
    setOperationError(null);
    try {
      const csrf = await getCsrfToken();
      const updated = await incrementGoal(goal.id, { delta }, csrf);
      setGoals((prev) => prev.map((g) => (g.id === goal.id ? updated : g)));
    } catch (err) {
      setOperationError(err?.message || "Failed to update progress.");
    } finally {
      setBusyGoalIds((prev) => {
        const next = new Set(prev);
        next.delete(goal.id);
        return next;
      });
    }
  };

  const handleDelete = async (goal) => {
    if (busyGoalIds.has(goal.id)) return;
    setBusyGoalIds((prev) => new Set(prev).add(goal.id));
    setOperationError(null);
    try {
      const csrf = await getCsrfToken();
      await deleteGoal(goal.id, csrf);
      setGoals((prev) => prev.filter((g) => g.id !== goal.id));
    } catch (err) {
      setOperationError(err?.message || "Failed to delete goal.");
    } finally {
      setBusyGoalIds((prev) => {
        const next = new Set(prev);
        next.delete(goal.id);
        return next;
      });
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Month Selector & New Goal CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[#E6EAF2] bg-white p-3.5 sm:p-4 shadow-xs">
        <div className="flex items-center justify-between sm:justify-start gap-2">
          <button
            type="button"
            onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
            aria-label="Previous month"
            className="min-h-[44px] min-w-[44px] rounded-xl border border-[#DCE3EF] bg-[#F7F9FD] px-3 text-xs font-semibold text-[#374151] hover:bg-[#EEF3FF] hover:text-[#2948D8] transition-colors cursor-pointer"
          >
            &larr; Prev
          </button>
          <span className="text-sm sm:text-base font-bold text-[#111827] min-w-[140px] text-center">
            {formatMonthLabel(selectedMonth)}
          </span>
          <button
            type="button"
            onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
            aria-label="Next month"
            className="min-h-[44px] min-w-[44px] rounded-xl border border-[#DCE3EF] bg-[#F7F9FD] px-3 text-xs font-semibold text-[#374151] hover:bg-[#EEF3FF] hover:text-[#2948D8] transition-colors cursor-pointer"
          >
            Next &rarr;
          </button>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#365CF5] px-4 text-xs sm:text-sm font-semibold text-white hover:bg-[#2848D8] transition-colors cursor-pointer shadow-xs"
        >
          <span>+ New Goal</span>
        </button>
      </div>

      {operationError && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {operationError}
        </div>
      )}

      {isLoading ? (
        <div className="py-12 text-center text-sm text-[#667085]">Loading monthly goals...</div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center space-y-3">
          <p className="text-sm text-rose-800 font-medium">{error}</p>
          <button
            type="button"
            onClick={() => loadGoals()}
            className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
          >
            Retry
          </button>
        </div>
      ) : goals.length === 0 ? (
        <EmptyState
          title={`No goals set for ${formatMonthLabel(selectedMonth)}`}
          description="Create a monthly target (e.g. Solve 50 Graph problems or Finish 4 chapters) to track progress."
          action={
            <button
              type="button"
              onClick={openCreateModal}
              className="min-h-[44px] rounded-xl bg-[#365CF5] px-4 text-xs font-semibold text-white hover:bg-[#2848D8]"
            >
              + Create Monthly Goal
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {goals.map((goal) => {
            const pct = Math.min(100, Math.round(((goal.currentValue || 0) / Math.max(1, goal.targetValue || 1)) * 100));
            const remaining = Math.max(0, (goal.targetValue || 1) - (goal.currentValue || 0));
            const isCompleted = goal.status === "completed";
            const isBusy = busyGoalIds.has(goal.id);

            return (
              <div
                key={goal.id}
                className={`rounded-2xl border bg-white p-4 shadow-xs space-y-3 ${
                  isCompleted ? "border-emerald-200" : "border-[#E6EAF2]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm sm:text-base font-bold text-[#111827]">
                        {goal.title}
                      </h3>
                      <span
                        className={`rounded-full px-2 py-0.5 text-3xs font-semibold uppercase ${
                          isCompleted
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-[#EEF3FF] text-[#2948D8] border border-[#C7D7FE]"
                        }`}
                      >
                        {goal.status}
                      </span>
                    </div>
                    {goal.description && (
                      <p className="text-xs text-[#667085] line-clamp-2">{goal.description}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(goal)}
                      className="rounded-lg px-2 py-1 text-xs font-medium text-[#667085] hover:bg-[#F4F6FB] hover:text-[#111827]"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDelete(goal)}
                      className="rounded-lg px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#111827]">
                      {goal.currentValue} / {goal.targetValue} {goal.unit || ""}
                    </span>
                    <span className="text-[#667085] font-medium">
                      {remaining === 0 ? "Target reached!" : `${remaining} remaining`} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-[#F1F4F9] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isCompleted ? "bg-emerald-600" : "bg-[#365CF5]"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {/* One-Tap +1 / -1 Controls (44px+ tap targets) */}
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isBusy || goal.currentValue <= 0}
                    onClick={() => handleIncrement(goal, -1)}
                    aria-label={`Decrement ${goal.title}`}
                    className="min-h-[44px] min-w-[44px] rounded-xl border border-[#DCE3EF] bg-white px-3 text-sm font-bold text-[#374151] hover:bg-[#F4F6FB] disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    -1
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleIncrement(goal, 1)}
                    aria-label={`Increment ${goal.title}`}
                    className="min-h-[44px] min-w-[56px] rounded-xl bg-[#365CF5] px-4 text-sm font-bold text-white hover:bg-[#2848D8] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    +1
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Goal Modal */}
      {showModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingGoal ? "Edit Goal" : "Create Goal"}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-5 sm:p-6 shadow-xl border border-[#E6EAF2] space-y-4">
            <h2 className="text-base font-bold text-[#111827]">
              {editingGoal ? "Edit Goal" : "New Monthly Goal"}
            </h2>
            <form onSubmit={handleSaveModal} className="space-y-3">
              <div>
                <label htmlFor="goal-title-input" className="block text-xs font-semibold text-[#111827] mb-1">
                  Title
                </label>
                <input
                  id="goal-title-input"
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Goal or milestone title"
                  maxLength={200}
                  required
                  className="w-full rounded-xl border border-[#DCE3EF] px-3 py-2 text-sm text-[#111827] focus:border-[#365CF5] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label htmlFor="goal-month-input" className="block text-xs font-semibold text-[#111827] mb-1">
                    Month
                  </label>
                  <input
                    id="goal-month-input"
                    type="month"
                    value={formMonth}
                    onChange={(e) => setFormMonth(e.target.value)}
                    required
                    className="w-full rounded-xl border border-[#DCE3EF] px-2.5 py-2 text-xs text-[#111827]"
                  />
                </div>
                <div>
                  <label htmlFor="goal-target-input" className="block text-xs font-semibold text-[#111827] mb-1">
                    Target
                  </label>
                  <input
                    id="goal-target-input"
                    type="number"
                    min={1}
                    max={100000}
                    value={formTarget}
                    onChange={(e) => setFormTarget(e.target.value)}
                    required
                    className="w-full rounded-xl border border-[#DCE3EF] px-2.5 py-2 text-xs text-[#111827]"
                  />
                </div>
                <div>
                  <label htmlFor="goal-unit-input" className="block text-xs font-semibold text-[#111827] mb-1">
                    Unit
                  </label>
                  <input
                    id="goal-unit-input"
                    type="text"
                    value={formUnit}
                    onChange={(e) => setFormUnit(e.target.value)}
                    placeholder="items"
                    maxLength={40}
                    className="w-full rounded-xl border border-[#DCE3EF] px-2.5 py-2 text-xs text-[#111827]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="goal-desc-input" className="block text-xs font-semibold text-[#111827] mb-1">
                  Description (optional)
                </label>
                <textarea
                  id="goal-desc-input"
                  rows={2}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  maxLength={2000}
                  className="w-full rounded-xl border border-[#DCE3EF] px-3 py-2 text-xs text-[#111827] focus:border-[#365CF5] focus:outline-none"
                />
              </div>

              {formError && (
                <p role="alert" className="text-xs text-rose-600 font-medium">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  disabled={isSubmitting}
                  className="min-h-[40px] rounded-xl border border-[#DCE3EF] px-4 text-xs font-semibold text-[#374151] hover:bg-[#F4F6FB]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="min-h-[40px] rounded-xl bg-[#365CF5] px-4 text-xs font-semibold text-white hover:bg-[#2848D8] disabled:opacity-50"
                >
                  {isSubmitting ? "Saving..." : "Save Goal"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
