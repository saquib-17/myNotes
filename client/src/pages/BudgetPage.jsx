import { useState, useEffect, useCallback, useMemo } from "react";
import { useAuth } from "../context/useAuth.js";
import {
  fetchBudgetSummary,
  upsertBudget,
  fetchExpenses,
  createExpense,
  updateExpense,
  deleteExpense,
} from "../services/notes.service.js";
import EmptyState from "../components/EmptyState.jsx";

const EXPENSE_CATEGORIES = ["Food", "Travel", "Bills", "Shopping", "Other"];

function getCurrentMonthString() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function getTodayString() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function shiftMonth(monthStr, delta) {
  const [y, m] = monthStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatMonthLabel(monthStr) {
  const [y, m] = monthStr.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, 1)));
}

function formatMoney(val, currency = "INR") {
  const num = Number(val || 0);
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: num % 1 === 0 ? 0 : 2,
    }).format(num);
  } catch {
    return `${currency} ${num.toFixed(0)}`;
  }
}

export default function BudgetPage() {
  const { getCsrfToken } = useAuth();
  const todayStr = getTodayString();

  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthString);
  const [summary, setSummary] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [entryFilter, setEntryFilter] = useState("all"); // 'all' | 'actual' | 'planned'
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [operationError, setOperationError] = useState(null);

  // Quick Add Expense state
  const [amountInput, setAmountInput] = useState("");
  const [categoryInput, setCategoryInput] = useState("Food");
  const [entryTypeInput, setEntryTypeInput] = useState("actual");
  const [noteInput, setNoteInput] = useState("");
  const [dateInput, setDateInput] = useState(todayStr);
  const [isSubmittingExp, setIsSubmittingExp] = useState(false);

  // Set Monthly Budget modal state
  const [showBudgetModal, setShowBudgetModal] = useState(false);
  const [budgetLimitInput, setBudgetLimitInput] = useState("");
  const [budgetCurrencyInput, setBudgetCurrencyInput] = useState("INR");
  const [isSavingBudget, setIsSavingBudget] = useState(false);
  const [budgetModalError, setBudgetModalError] = useState(null);

  // Edit Expense modal state
  const [editingExpense, setEditingExpense] = useState(null);
  const [editAmount, setEditAmount] = useState("");
  const [editCategory, setEditCategory] = useState("Food");
  const [editType, setEditType] = useState("actual");
  const [editDate, setEditDate] = useState(todayStr);
  const [editNote, setEditNote] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const loadBudgetData = useCallback(
    async (signal) => {
      setIsLoading(true);
      setError(null);
      try {
        const [sumRes, expRes] = await Promise.all([
          fetchBudgetSummary({ month: selectedMonth, today: todayStr }, signal),
          fetchExpenses(
            {
              month: selectedMonth,
              entryType: entryFilter === "all" ? undefined : entryFilter,
            },
            signal
          ),
        ]);
        if (!signal?.aborted) {
          setSummary(sumRes);
          setExpenses(expRes?.expenses || []);
        }
      } catch (err) {
        if (err.name === "AbortError" || signal?.aborted) return;
        setError(err?.message || "Failed to load budget data.");
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [selectedMonth, entryFilter, todayStr]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadBudgetData(controller.signal);
    return () => controller.abort();
  }, [loadBudgetData]);

  const handleOpenBudgetModal = () => {
    setBudgetLimitInput(summary?.totalLimit ? String(summary.totalLimit) : "");
    setBudgetCurrencyInput(summary?.currency || "INR");
    setBudgetModalError(null);
    setShowBudgetModal(true);
  };

  const handleSaveBudget = async (e) => {
    e.preventDefault();
    const num = Number(budgetLimitInput);
    if (!Number.isFinite(num) || num < 0) {
      setBudgetModalError("Please enter a valid non-negative budget limit.");
      return;
    }
    setIsSavingBudget(true);
    setBudgetModalError(null);
    try {
      const csrf = await getCsrfToken();
      await upsertBudget(
        {
          month: selectedMonth,
          totalLimit: num,
          currency: budgetCurrencyInput,
        },
        csrf
      );
      setShowBudgetModal(false);
      await loadBudgetData();
    } catch (err) {
      setBudgetModalError(err?.message || "Failed to save monthly budget.");
    } finally {
      setIsSavingBudget(false);
    }
  };

  const handleQuickAddExpense = async (e) => {
    e.preventDefault();
    const num = Number(amountInput);
    if (!Number.isFinite(num) || num <= 0) {
      setOperationError("Enter an amount greater than 0.");
      return;
    }
    setIsSubmittingExp(true);
    setOperationError(null);
    try {
      const csrf = await getCsrfToken();
      await createExpense(
        {
          expenseDate: dateInput || todayStr,
          amount: num,
          category: categoryInput,
          entryType: entryTypeInput,
          note: noteInput.trim() || null,
        },
        csrf
      );
      setAmountInput("");
      setNoteInput("");
      await loadBudgetData();
    } catch (err) {
      setOperationError(err?.message || "Failed to log expense.");
    } finally {
      setIsSubmittingExp(false);
    }
  };

  const handleConvertPlannedToActual = async (exp) => {
    setOperationError(null);
    try {
      const csrf = await getCsrfToken();
      await updateExpense(exp.id, { entryType: "actual" }, csrf);
      await loadBudgetData();
    } catch (err) {
      setOperationError(err?.message || "Failed to update expense.");
    }
  };

  const handleOpenEditExpense = (exp) => {
    setEditingExpense(exp);
    setEditAmount(String(exp.amount));
    setEditCategory(exp.category || "Other");
    setEditType(exp.entryType || "actual");
    setEditDate(exp.expenseDate || todayStr);
    setEditNote(exp.note || "");
  };

  const handleSaveEditExpense = async (e) => {
    e.preventDefault();
    if (!editingExpense) return;
    const num = Number(editAmount);
    if (!Number.isFinite(num) || num <= 0) {
      setOperationError("Amount must be greater than 0.");
      return;
    }
    setIsSavingEdit(true);
    setOperationError(null);
    try {
      const csrf = await getCsrfToken();
      await updateExpense(
        editingExpense.id,
        {
          expenseDate: editDate,
          amount: num,
          category: editCategory,
          entryType: editType,
          note: editNote.trim() || null,
        },
        csrf
      );
      setEditingExpense(null);
      await loadBudgetData();
    } catch (err) {
      setOperationError(err?.message || "Failed to save expense changes.");
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteExpense = async (id) => {
    setOperationError(null);
    try {
      const csrf = await getCsrfToken();
      await deleteExpense(id, csrf);
      await loadBudgetData();
    } catch (err) {
      setOperationError(err?.message || "Failed to delete expense.");
    }
  };

  const groupedExpenses = useMemo(() => {
    const groups = new Map();
    for (const exp of expenses) {
      const key = exp.expenseDate || "Other";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(exp);
    }
    return Array.from(groups.entries());
  }, [expenses]);

  const currency = summary?.currency || "INR";
  const totalLimit = summary?.totalLimit || 0;
  const actualSpent = summary?.actualSpent || 0;
  const pctUsed = totalLimit > 0 ? Math.min(100, Math.round((actualSpent / totalLimit) * 100)) : 0;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Month Selector & Set Budget CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 sm:p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)]">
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
          onClick={handleOpenBudgetModal}
          className="min-h-[44px] inline-flex items-center justify-center rounded-xl bg-[#365CF5] px-4 text-xs sm:text-sm font-semibold text-white hover:bg-[#2848D8] transition-colors cursor-pointer shadow-xs"
        >
          Set Monthly Budget
        </button>
      </div>

      {operationError && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {operationError}
        </div>
      )}

      {/* Top 3 Summary Cards + Progress Bar */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)] space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="rounded-xl border border-[#E6EAF2] bg-[#F7F9FD] p-3.5 space-y-1">
            <p className="text-2xs font-bold uppercase tracking-wider text-[#667085]">Remaining</p>
            <p className={`text-xl font-extrabold ${(summary?.remaining ?? 0) < 0 ? "text-rose-600" : "text-[#111827]"}`}>
              {formatMoney(summary?.remaining ?? 0, currency)}
            </p>
            <p className="text-2xs text-[#667085]">of {formatMoney(totalLimit, currency)} limit</p>
          </div>

          <div className="rounded-xl border border-[#C7D7FE] bg-[#EEF3FF]/60 p-3.5 space-y-1">
            <p className="text-2xs font-bold uppercase tracking-wider text-[#2948D8]">Daily Safe Spend</p>
            <p className="text-xl font-extrabold text-[#111827]">
              {formatMoney(summary?.dailySafeSpend ?? 0, currency)}
            </p>
            <p className="text-2xs text-[#667085]">{summary?.daysLeft ?? 0} days left in month</p>
          </div>

          <div className="rounded-xl border border-[#E6EAF2] bg-[#F7F9FD] p-3.5 space-y-1">
            <p className="text-2xs font-bold uppercase tracking-wider text-[#667085]">Today&apos;s Spent</p>
            <p className="text-xl font-extrabold text-[#111827]">
              {formatMoney(summary?.todaySpent ?? 0, currency)}
            </p>
            <p className="text-2xs text-[#667085]">
              Planned: {formatMoney(summary?.plannedTotal ?? 0, currency)}
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#111827]">
              Spent {formatMoney(actualSpent, currency)}
            </span>
            <span className="font-semibold text-[#667085]">{pctUsed}% used</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-[#F1F4F9] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                pctUsed >= 95 ? "bg-rose-600" : pctUsed >= 75 ? "bg-amber-500" : "bg-[#365CF5]"
              }`}
              style={{ width: `${pctUsed}%` }}
            />
          </div>
        </div>
      </div>

      {/* Quick Add Expense Card */}
      <form
        onSubmit={handleQuickAddExpense}
        className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_12px_rgba(15,23,42,0.04)] space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#111827]">Quick Add Expense</h2>
          <div className="inline-flex rounded-xl bg-[#F4F6FB] border border-[#E6EAF2] p-0.5">
            {["actual", "planned"].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setEntryTypeInput(t)}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold capitalize transition-colors cursor-pointer ${
                  entryTypeInput === t ? "bg-white text-[#365CF5] shadow-2xs" : "text-[#667085]"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-3">
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="Amount"
              aria-label="Expense amount"
              required
              className="w-full min-h-[44px] rounded-xl border border-[#DCE3EF] bg-white px-3 text-sm font-semibold text-[#111827] focus:border-[#365CF5] focus:outline-none"
            />
          </div>
          <div className="sm:col-span-5">
            <input
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Short note (optional)"
              aria-label="Expense note"
              maxLength={200}
              className="w-full min-h-[44px] rounded-xl border border-[#DCE3EF] bg-white px-3 text-sm text-[#111827] focus:border-[#365CF5] focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <input
              type="date"
              value={dateInput}
              onChange={(e) => setDateInput(e.target.value)}
              aria-label="Expense date"
              className="w-full min-h-[44px] rounded-xl border border-[#DCE3EF] bg-white px-2.5 text-xs text-[#374151]"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={isSubmittingExp || !amountInput}
              className="w-full min-h-[44px] rounded-xl bg-[#365CF5] text-xs sm:text-sm font-semibold text-white hover:bg-[#2848D8] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {isSubmittingExp ? "Adding..." : "Add"}
            </button>
          </div>
        </div>

        {/* Category Chips */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {EXPENSE_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryInput(cat)}
              className={`min-h-[38px] rounded-xl px-3 text-xs font-semibold border transition-colors cursor-pointer ${
                categoryInput === cat
                  ? "bg-[#EEF3FF] border-[#365CF5] text-[#2948D8]"
                  : "bg-[#F7F9FD] border-[#E6EAF2] text-[#667085] hover:text-[#111827]"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </form>

      {/* Expense Log with Filter Pills */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <h2 className="text-sm font-bold text-[#111827]">Expenses</h2>
          <div className="inline-flex rounded-xl bg-[#F4F6FB] border border-[#E6EAF2] p-0.5 self-start">
            {["all", "actual", "planned"].map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setEntryFilter(f)}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold capitalize transition-colors cursor-pointer ${
                  entryFilter === f ? "bg-white text-[#111827] shadow-2xs" : "text-[#667085]"
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="py-8 text-center text-xs text-[#667085]">Loading expenses...</div>
        ) : error ? (
          <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-xs text-rose-700">
            {error}
          </div>
        ) : groupedExpenses.length === 0 ? (
          <EmptyState
            title="No expenses recorded"
            description="Log an expense above or set your monthly budget limit to start tracking."
          />
        ) : (
          <div className="space-y-4">
            {groupedExpenses.map(([dateStr, items]) => (
              <div key={dateStr} className="space-y-2">
                <p className="text-2xs font-bold uppercase tracking-wider text-[#667085] border-b border-[#F1F4F9] pb-1">
                  {dateStr}
                </p>
                <div className="space-y-2">
                  {items.map((exp) => (
                    <div
                      key={exp.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#E6EAF2] bg-[#F7F9FD] p-3"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-[#111827]">
                            {formatMoney(exp.amount, currency)}
                          </span>
                          <span className="rounded-full bg-white border border-[#DCE3EF] px-2 py-0.5 text-3xs font-semibold text-[#374151]">
                            {exp.category}
                          </span>
                          {exp.entryType === "planned" && (
                            <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-3xs font-semibold text-amber-800">
                              Planned
                            </span>
                          )}
                        </div>
                        {exp.note && (
                          <p className="text-xs text-[#667085] truncate">{exp.note}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {exp.entryType === "planned" && (
                          <button
                            type="button"
                            onClick={() => handleConvertPlannedToActual(exp)}
                            className="min-h-[38px] rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            Mark Paid
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenEditExpense(exp)}
                          className="min-h-[38px] rounded-lg border border-[#DCE3EF] bg-white px-2.5 text-xs font-medium text-[#374151] hover:bg-[#F4F6FB]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteExpense(exp.id)}
                          className="min-h-[38px] rounded-lg px-2 text-xs font-medium text-rose-600 hover:bg-rose-50"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Set Monthly Budget Modal */}
      {showBudgetModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Set Monthly Budget"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl border border-[#E6EAF2] space-y-4">
            <h2 className="text-base font-bold text-[#111827]">
              Set Budget &middot; {formatMonthLabel(selectedMonth)}
            </h2>
            <form onSubmit={handleSaveBudget} className="space-y-3">
              <div>
                <label htmlFor="budget-limit-input" className="block text-xs font-semibold text-[#111827] mb-1">
                  Monthly Limit
                </label>
                <input
                  id="budget-limit-input"
                  type="number"
                  step="0.01"
                  min="0"
                  value={budgetLimitInput}
                  onChange={(e) => setBudgetLimitInput(e.target.value)}
                  placeholder="e.g. 5000"
                  required
                  className="w-full min-h-[42px] rounded-xl border border-[#DCE3EF] px-3 text-sm text-[#111827]"
                />
              </div>
              <div>
                <label htmlFor="budget-currency-input" className="block text-xs font-semibold text-[#111827] mb-1">
                  Currency
                </label>
                <select
                  id="budget-currency-input"
                  value={budgetCurrencyInput}
                  onChange={(e) => setBudgetCurrencyInput(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#DCE3EF] px-3 text-xs font-semibold text-[#111827]"
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                </select>
              </div>
              {budgetModalError && (
                <p role="alert" className="text-xs text-rose-600">{budgetModalError}</p>
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowBudgetModal(false)}
                  className="min-h-[40px] rounded-xl border border-[#DCE3EF] px-4 text-xs font-semibold text-[#374151]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingBudget}
                  className="min-h-[40px] rounded-xl bg-[#365CF5] px-4 text-xs font-semibold text-white hover:bg-[#2848D8]"
                >
                  {isSavingBudget ? "Saving..." : "Save Budget"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Expense Modal */}
      {editingExpense && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Expense"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl border border-[#E6EAF2] space-y-4">
            <h2 className="text-base font-bold text-[#111827]">Edit Expense</h2>
            <form onSubmit={handleSaveEditExpense} className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="edit-exp-amount" className="block text-xs font-semibold text-[#111827] mb-1">
                    Amount
                  </label>
                  <input
                    id="edit-exp-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    required
                    className="w-full min-h-[40px] rounded-xl border border-[#DCE3EF] px-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="edit-exp-date" className="block text-xs font-semibold text-[#111827] mb-1">
                    Date
                  </label>
                  <input
                    id="edit-exp-date"
                    type="date"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    required
                    className="w-full min-h-[40px] rounded-xl border border-[#DCE3EF] px-2 text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="edit-exp-cat" className="block text-xs font-semibold text-[#111827] mb-1">
                    Category
                  </label>
                  <select
                    id="edit-exp-cat"
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-[#DCE3EF] px-2.5 text-xs"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-exp-type" className="block text-xs font-semibold text-[#111827] mb-1">
                    Type
                  </label>
                  <select
                    id="edit-exp-type"
                    value={editType}
                    onChange={(e) => setEditType(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-[#DCE3EF] px-2.5 text-xs"
                  >
                    <option value="actual">Actual</option>
                    <option value="planned">Planned</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="edit-exp-note" className="block text-xs font-semibold text-[#111827] mb-1">
                  Note
                </label>
                <input
                  id="edit-exp-note"
                  type="text"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="Short note (optional)"
                  maxLength={200}
                  className="w-full min-h-[40px] rounded-xl border border-[#DCE3EF] px-3 text-xs"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingExpense(null)}
                  className="min-h-[40px] rounded-xl border border-[#DCE3EF] px-4 text-xs font-semibold text-[#374151]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="min-h-[40px] rounded-xl bg-[#365CF5] px-4 text-xs font-semibold text-white hover:bg-[#2848D8]"
                >
                  {isSavingEdit ? "Saving..." : "Save"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
