import { useState, useCallback, useEffect, useRef } from "react";
import { Link, useNavigate, useOutletContext } from "react-router-dom";
import {
  fetchDashboardOverview,
  createNote,
  fetchTodayTasks,
  fetchDueRevisionItems,
  fetchGoals,
  fetchBudgetSummary,
} from "../services/notes.service.js";
import { useAuth } from "../context/useAuth.js";
import { useWorkspace } from "../context/useWorkspace.js";

/**
 * Formats a YYYY-MM-DD UTC date string into e.g. "Wednesday, October 28, 2026".
 */
function formatDisplayDate(dateStr) {
  let dateObj;
  if (!dateStr || typeof dateStr !== "string") {
    dateObj = new Date();
  } else {
    const [year, month, day] = dateStr.split("-").map(Number);
    dateObj = new Date(Date.UTC(year, month - 1, day));
  }
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(dateObj);
}

/**
 * Formats note updated_at timestamp cleanly.
 */
function formatNoteTimestamp(isoStr) {
  if (!isoStr) return "";
  try {
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return "";
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(d);
  } catch {
    return "";
  }
}

/**
 * Returns a clean display name only if it is explicitly set and is NOT an email
 * address or the local-part prefix of the user's email.
 */
function resolveGreetingName(user, dashboardUser) {
  const email = (dashboardUser?.email || user?.email || "").trim().toLowerCase();
  const emailPrefix = email.includes("@") ? email.split("@")[0].trim() : "";

  const candidates = [
    user?.displayName,
    dashboardUser?.displayName,
    dashboardUser?.name,
    user?.name,
  ];

  for (const raw of candidates) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (trimmed.includes("@")) continue;
    if (emailPrefix && trimmed.toLowerCase() === emailPrefix) continue;
    return trimmed;
  }

  return null;
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const { user, logout, getCsrfToken } = useAuth();
  const { activeWorkspaceId, activeWorkspace } = useWorkspace();
  const outletCtx = useOutletContext();
  const insideAppLayout = Boolean(outletCtx?.insideAppLayout);

  const [dashboardData, setDashboardData] = useState(null);
  const [isLoadingDashboard, setIsLoadingDashboard] = useState(true);
  const [dashboardError, setDashboardError] = useState("");

  // Quick capture state
  const [quickNoteTitle, setQuickNoteTitle] = useState("");
  const [isCreatingNote, setIsCreatingNote] = useState(false);
  const [quickNoteError, setQuickNoteError] = useState("");

  // Discipline, Revision, Monthly Goals & Budget live summaries
  const [disciplineSummary, setDisciplineSummary] = useState({ habitsDone: 0, habitsTotal: 0 });
  const [dueRevisionCount, setDueRevisionCount] = useState(0);
  const [activeMonthlyGoals, setActiveMonthlyGoals] = useState([]);
  const [budgetSummary, setBudgetSummary] = useState(null);

  // Standalone mode logout state
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  const activeDashboardReqRef = useRef(0);

  const loadDashboard = useCallback(async () => {
    const requestId = ++activeDashboardReqRef.current;
    setIsLoadingDashboard(true);
    setDashboardError("");
    try {
      const data = await fetchDashboardOverview();
      if (activeDashboardReqRef.current === requestId) {
        setDashboardData(data);
      }
    } catch (err) {
      if (activeDashboardReqRef.current === requestId) {
        setDashboardError(err?.message || "Failed to load dashboard overview.");
      }
    } finally {
      if (activeDashboardReqRef.current === requestId) {
        setIsLoadingDashboard(false);
      }
    }
  }, []);

  useEffect(() => {
    loadDashboard();

    const controller = new AbortController();
    const todayStr = new Date().toISOString().slice(0, 10);

    fetchTodayTasks(todayStr, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted && res?.summary) {
          setDisciplineSummary({
            habitsDone: res.summary.habitsDone || 0,
            habitsTotal: res.summary.habitsTotal || 0,
          });
        }
      })
      .catch(() => {});

    fetchDueRevisionItems(todayStr, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted && res) {
          setDueRevisionCount(res.total ?? (res.items?.length || 0));
        }
      })
      .catch(() => {});

    fetchGoals({ month: todayStr.slice(0, 7), status: "active" }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted && res?.goals) {
          setActiveMonthlyGoals(res.goals);
        }
      })
      .catch(() => {});

    fetchBudgetSummary({ month: todayStr.slice(0, 7), today: todayStr }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted && res) {
          setBudgetSummary(res);
        }
      })
      .catch(() => {});

    return () => controller.abort();
  }, [loadDashboard, activeWorkspaceId]);

  const handleQuickNoteSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setQuickNoteError("");
    const trimmed = quickNoteTitle.trim();
    if (!trimmed) {
      navigate("/notes");
      return;
    }
    setIsCreatingNote(true);
    try {
      const csrf = getCsrfToken ? await getCsrfToken() : null;
      if (csrf) {
        const newNote = await createNote({ title: trimmed, csrfToken: csrf });
        setQuickNoteTitle("");
        navigate(`/notes/${newNote.id}`);
      } else {
        setQuickNoteError("Unable to verify session token. Please try again.");
      }
    } catch (err) {
      setQuickNoteError(err?.message || "Failed to create note. Please try again.");
    } finally {
      setIsCreatingNote(false);
    }
  };

  async function handleLogout() {
    if (isLoggingOut) return;
    setLogoutError("");
    setIsLoggingOut(true);
    try {
      await logout();
    } catch {
      setIsLoggingOut(false);
      setLogoutError(
        "Sign-out failed — your session may still be active on the server. " +
        "Try again or close the browser to end the session."
      );
    }
  }

  const greetingName = resolveGreetingName(user, dashboardData?.user);
  const formattedDate = formatDisplayDate(dashboardData?.date);
  const allRecentNotes = dashboardData?.recent?.notes || [];
  const recentNotes = allRecentNotes.slice(0, 5);
  const pinnedNotes = allRecentNotes.filter((n) => Boolean(n.pinned)).slice(0, 4);

  const cardBase = "rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_12px_rgba(15,23,42,0.04)]";

  const content = (
    <div className="space-y-5 pb-6">
      {/* Error State Banner */}
      {dashboardError && !logoutError && (
        <div
          role="alert"
          data-testid="dashboard-error-banner"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex items-center justify-between gap-4 shadow-xs"
        >
          <span>{dashboardError}</span>
          <button
            type="button"
            onClick={loadDashboard}
            className="rounded-xl border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 cursor-pointer transition-colors"
          >
            Retry
          </button>
        </div>
      )}

      {/* Clean 2-Column Desktop Grid (1-col on mobile) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* Left Column (lg:col-span-2): Greeting + Quick Capture, Active Monthly Goals, Recent Notes */}
        <div className="lg:col-span-2 space-y-5 min-w-0">
          {/* Block 1: Hero Greeting + Quick Capture */}
          <section
            aria-labelledby="today-welcome-heading"
            className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-white via-white to-[#F4F1FA] border border-slate-200/80 p-5 sm:p-6 shadow-[0_2px_12px_rgba(15,23,42,0.04)] space-y-4"
          >
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <p className="text-[11px] font-bold tracking-wider text-[#667085] uppercase">
                  {formattedDate}
                </p>
                <h1 id="today-welcome-heading" className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827]">
                  {greetingName ? `Welcome back, ${greetingName}` : "Welcome back"}
                </h1>
                <div className="pt-0.5 flex items-center gap-2">
                  <span className="inline-flex items-center rounded-lg bg-[#EEF3FF] px-2.5 py-0.5 text-xs font-semibold text-[#2948D8] border border-[#C7D7FE]">
                    <span className="sr-only">Workspace: </span>
                    {activeWorkspace?.name || "Personal Workspace"}
                  </span>
                </div>
              </div>

              {/* Subtle Notebook & Pencil Accent Illustration */}
              <div className="hidden sm:flex items-center justify-center flex-shrink-0 w-28 h-24 opacity-95" aria-hidden="true">
                <svg viewBox="0 0 160 120" fill="none" className="w-full h-full drop-shadow-xs">
                  <ellipse cx="90" cy="82" rx="56" ry="28" fill="#EEF3FF" />
                  <rect x="128" y="64" width="14" height="24" rx="3" fill="#DCE3EF" stroke="#B0C0DB" strokeWidth="1.5" />
                  <line x1="133" y1="50" x2="133" y2="64" stroke="#365CF5" strokeWidth="2.5" strokeLinecap="round" />
                  <line x1="137" y1="48" x2="137" y2="64" stroke="#6554D9" strokeWidth="2.5" strokeLinecap="round" />
                  <path d="M40 62 L94 40 C98 39 102 41 104 45 L115 73 C117 77 114 81 110 83 L56 105 C52 106 48 104 46 100 L35 72 C33 68 36 64 40 62 Z" fill="#5B4DFB" stroke="#365CF5" strokeWidth="1.5" />
                  <path d="M43 68 L97 46 L116 76 L62 98 Z" fill="#FFFFFF" stroke="#DCE3EF" strokeWidth="1" />
                  <path d="M80 46 L88 84 L94 80 L97 86 L88 43 Z" fill="#A5B4FC" />
                </svg>
              </div>
            </div>

            <form onSubmit={handleQuickNoteSubmit} className="space-y-3 pt-1">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="flex flex-1 items-center gap-2.5 rounded-xl border border-[#DCE3EF] bg-white px-3 py-1.5 shadow-2xs focus-within:border-[#365CF5]">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EEF1FF] text-[#365CF5] shrink-0" aria-hidden="true">
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L6.832 19.82a4.5 4.5 0 01-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 011.13-1.897L16.863 4.487zm0 0L19.5 7.125" />
                    </svg>
                  </div>
                  <input
                    type="text"
                    value={quickNoteTitle}
                    onChange={(e) => {
                      setQuickNoteTitle(e.target.value);
                      if (quickNoteError) setQuickNoteError("");
                    }}
                    placeholder="Write a quick note..."
                    aria-label="Quick note input"
                    className="flex-1 bg-transparent py-1.5 text-sm text-[#111827] placeholder:text-[#8A94A6] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isCreatingNote}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#365CF5] hover:bg-[#2848D8] px-4 text-xs sm:text-sm font-semibold text-white shadow-xs transition-colors disabled:opacity-60 cursor-pointer shrink-0"
                >
                  <span>{isCreatingNote ? "Creating..." : "Create note"}</span>
                  <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                  </svg>
                </button>
              </div>

              {quickNoteError && (
                <p role="alert" className="text-xs font-medium text-[#D14343]">
                  {quickNoteError}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to="/notes"
                  className="min-h-[36px] inline-flex items-center rounded-xl border border-slate-200/80 bg-[#F7F9FD] hover:bg-[#EEF3FF] hover:text-[#2948D8] px-3 text-xs font-semibold text-[#374151] transition-colors"
                >
                  + Note
                </Link>
                <Link
                  to="/tasks"
                  className="min-h-[36px] inline-flex items-center rounded-xl border border-slate-200/80 bg-[#F7F9FD] hover:bg-[#EEF3FF] hover:text-[#2948D8] px-3 text-xs font-semibold text-[#374151] transition-colors"
                >
                  + Task
                </Link>
                <Link
                  to="/revision"
                  className="min-h-[36px] inline-flex items-center rounded-xl border border-slate-200/80 bg-[#F7F9FD] hover:bg-[#EEF3FF] hover:text-[#2948D8] px-3 text-xs font-semibold text-[#374151] transition-colors"
                >
                  + Revision
                </Link>
              </div>
            </form>
          </section>

          {/* Block 2 (Left): Active Monthly Goals */}
          <section aria-labelledby="active-goals-heading" className={`${cardBase} p-4 sm:p-5 space-y-3.5`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EEF3FF] text-[#365CF5]" aria-hidden="true">
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
                  </svg>
                </div>
                <h2 id="active-goals-heading" className="text-sm sm:text-base font-bold text-[#111827]">
                  Active Monthly Goals
                </h2>
              </div>
              <div className="flex items-center gap-3">
                <Link to="/calendar" className="text-xs font-semibold text-[#667085] hover:text-[#365CF5]">
                  Calendar
                </Link>
                <Link to="/goals" className="text-xs font-semibold text-[#365CF5] hover:text-[#2848D8]">
                  View all &rarr;
                </Link>
              </div>
            </div>

            {activeMonthlyGoals.length > 0 ? (
              <div className="space-y-3">
                {activeMonthlyGoals.slice(0, 3).map((goal) => {
                  const pct = Math.min(100, Math.round(((goal.currentValue || 0) / Math.max(1, goal.targetValue || 1)) * 100));
                  return (
                    <div key={goal.id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#111827] truncate">{goal.title}</span>
                        <span className="text-[#667085] font-medium shrink-0">
                          {goal.currentValue}/{goal.targetValue} {goal.unit || ""} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-[#F1F4F9] overflow-hidden">
                        <div className="h-full rounded-full bg-[#365CF5] transition-all" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[#667085]">
                No active goals this month.{" "}
                <Link to="/goals" className="font-semibold text-[#365CF5] hover:underline">
                  Set a goal &rarr;
                </Link>
              </p>
            )}
          </section>

          {/* Block 3 (Left): Recent Notes */}
          <section aria-labelledby="recent-notes-heading" className={`${cardBase} p-4 sm:p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EEF1FF] text-[#6554D9]" aria-hidden="true">
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                  </svg>
                </div>
                <h2 id="recent-notes-heading" className="text-sm sm:text-base font-bold text-[#111827]">
                  Recent Notes
                </h2>
              </div>
              <Link to="/notes" className="text-xs font-semibold text-[#365CF5] hover:text-[#2848D8]">
                View all &rarr;
              </Link>
            </div>

            {isLoadingDashboard && !dashboardData ? (
              <div className="py-6 text-center text-xs text-[#667085]">Loading recent notes...</div>
            ) : recentNotes.length > 0 ? (
              <div className="divide-y divide-[#F1F4F9]">
                {recentNotes.map((note) => (
                  <Link
                    key={note.id}
                    to={`/notes/${note.id}`}
                    className="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-1 hover:bg-[#F7F9FD] rounded-xl px-2 -mx-2 transition-colors group"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#111827] group-hover:text-[#365CF5] truncate">
                        {note.title || "Untitled Note"}
                      </p>
                      {(note.snippet || note.preview) && (
                        <p className="text-xs text-[#667085] truncate mt-0.5">
                          {note.snippet || note.preview}
                        </p>
                      )}
                    </div>
                    {formatNoteTimestamp(note.updated_at) && (
                      <span className="text-2xs text-[#8A94A6] shrink-0">
                        {formatNoteTimestamp(note.updated_at)}
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#667085]">
                No active notes yet.{" "}
                <Link to="/notes" className="font-semibold text-[#365CF5] hover:underline">
                  Create your first note &rarr;
                </Link>
              </p>
            )}
          </section>
        </div>

        {/* Right Column (lg:col-span-1): Accent Highlight Card + Compact Quick Access / Pinned */}
        <div className="lg:col-span-1 space-y-5 min-w-0">
          {/* Vibrant Indigo/Purple Accent Card: Today's Discipline & Due for Revision */}
          <section
            aria-label="Daily Progress Highlights"
            className="rounded-2xl bg-gradient-to-br from-[#5B4DFB] via-[#4F46E5] to-[#365CF5] p-5 text-white shadow-[0_6px_20px_rgba(54,92,245,0.22)] space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold tracking-wide text-white">Daily Pulse</h2>
                <p className="text-2xs text-indigo-100">Habits &amp; spaced repetition</p>
              </div>
              <Link
                to="/calendar"
                className="rounded-xl bg-white/15 hover:bg-white/25 px-2.5 py-1 text-2xs font-semibold text-white transition-colors backdrop-blur-xs"
              >
                Calendar &rarr;
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <Link
                to="/tasks"
                className="min-h-[88px] rounded-xl bg-white/15 hover:bg-white/25 p-3.5 transition-colors backdrop-blur-xs flex flex-col justify-between group"
              >
                <span className="text-2xs font-bold uppercase tracking-wider text-indigo-100">
                  Today&apos;s Discipline
                </span>
                <div>
                  <p className="text-xl font-extrabold text-white leading-tight">
                    {disciplineSummary.habitsDone}/{disciplineSummary.habitsTotal} done
                  </p>
                  <p className="text-2xs text-indigo-100 group-hover:underline mt-0.5">
                    Open Tasks &rarr;
                  </p>
                </div>
              </Link>

              <Link
                to="/revision"
                className="min-h-[88px] rounded-xl bg-white/15 hover:bg-white/25 p-3.5 transition-colors backdrop-blur-xs flex flex-col justify-between group"
              >
                <span className="text-2xs font-bold uppercase tracking-wider text-indigo-100">
                  Due for Revision
                </span>
                <div>
                  <p className="text-xl font-extrabold text-white leading-tight">
                    {dueRevisionCount} {dueRevisionCount === 1 ? "item" : "items"} due
                  </p>
                  <p className="text-2xs text-indigo-100 group-hover:underline mt-0.5">
                    Review Now &rarr;
                  </p>
                </div>
              </Link>
            </div>
          </section>

          {/* Compact Budget Summary Card */}
          <Link
            to="/budget"
            className={`block ${cardBase} p-4 sm:p-5 hover:border-[#365CF5] transition-colors space-y-2.5 group`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700" aria-hidden="true">
                  <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 00-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 01-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 003 15h-.75" />
                  </svg>
                </div>
                <h2 className="text-sm font-bold text-[#111827] group-hover:text-[#365CF5]">
                  Budget
                </h2>
              </div>
              <span className="text-xs font-semibold text-[#365CF5]">Manage &rarr;</span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl bg-[#F7F9FD] border border-[#E6EAF2] p-2.5">
                <p className="text-2xs text-[#667085]">Remaining</p>
                <p className="font-bold text-[#111827] text-sm">
                  {budgetSummary?.currency || "INR"} {Math.round(budgetSummary?.remaining ?? 0)}
                </p>
              </div>
              <div className="rounded-xl bg-[#EEF3FF]/60 border border-[#C7D7FE] p-2.5">
                <p className="text-2xs text-[#2948D8]">Daily Safe Spend</p>
                <p className="font-bold text-[#111827] text-sm">
                  {budgetSummary?.currency || "INR"} {Math.round(budgetSummary?.dailySafeSpend ?? 0)}
                </p>
              </div>
            </div>
          </Link>

          {/* Compact Quick Access / Pinned Notes Card */}
          <section aria-labelledby="quick-access-heading" className={`${cardBase} p-4 sm:p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#EEF3FF] text-[#365CF5]" aria-hidden="true">
                  <svg className="h-3.5 w-3.5" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                </div>
                <h2 id="quick-access-heading" className="text-sm font-bold text-[#111827]">
                  Quick Access
                </h2>
              </div>
              <Link to="/notes" className="text-xs font-semibold text-[#365CF5] hover:underline">
                All notes &rarr;
              </Link>
            </div>

            {pinnedNotes.length > 0 ? (
              <div className="space-y-1.5">
                {pinnedNotes.map((pn) => (
                  <Link
                    key={pn.id}
                    to={`/notes/${pn.id}`}
                    className="flex items-center gap-2 rounded-xl border border-slate-200/70 bg-[#F7F9FD] hover:bg-[#EEF3FF] hover:border-[#C7D7FE] px-3 py-2 text-xs font-medium text-[#111827] hover:text-[#2948D8] transition-colors"
                  >
                    <span className="truncate">{pn.title || "Untitled Note"}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#667085]">
                Pin a note in{" "}
                <Link to="/notes" className="font-semibold text-[#365CF5] hover:underline">
                  Notes
                </Link>{" "}
                for quick access here.
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );

  if (insideAppLayout) {
    return content;
  }

  return (
    <div className="min-h-screen bg-[#F4F6FB] text-[#111827] flex flex-col">
      <header className="border-b border-[#E6EAF2] bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-8 w-8 rounded-xl bg-[#EEF3FF] flex items-center justify-center text-[#365CF5] font-bold text-sm">
              M
            </div>
            <p className="text-sm font-bold text-[#111827]">MyNotes</p>
          </div>
          <button
            id="logout-btn"
            type="button"
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="inline-flex items-center rounded-xl border border-[#DCE3EF] bg-white px-3 py-1.5 text-xs font-semibold text-[#374151] hover:bg-[#F4F6FB]"
          >
            {isLoggingOut ? "Signing out..." : "Log out"}
          </button>
        </div>
        {logoutError && (
          <div role="alert" className="max-w-7xl mx-auto px-4 py-2 text-xs text-rose-700">
            {logoutError}
          </div>
        )}
      </header>
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 py-5">
        {content}
      </main>
    </div>
  );
}
