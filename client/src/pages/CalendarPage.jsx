import { useState, useEffect, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/useAuth.js";
import {
  fetchCalendarRange,
  fetchCalendarDay,
  logTaskCompletion,
  completeTask,
  reopenTask,
  reviewRevisionItem,
  createCalendarEvent,
  updateCalendarEvent,
  deleteCalendarEvent,
} from "../services/notes.service.js";

const EVENT_CATEGORIES = [
  { value: "event", label: "Event", dot: "bg-[#365CF5]", badge: "bg-[#EEF3FF] text-[#2948D8] border-[#C7D7FE]" },
  { value: "birthday", label: "Birthday", dot: "bg-rose-500", badge: "bg-rose-50 text-rose-700 border-rose-200" },
  { value: "outing", label: "Outing", dot: "bg-emerald-500", badge: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  { value: "reminder", label: "Reminder", dot: "bg-amber-500", badge: "bg-amber-50 text-amber-800 border-amber-200" },
];

function getTodayString() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getMonthBounds(monthStr) {
  const [y, m] = monthStr.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    start: `${monthStr}-01`,
    end: `${monthStr}-${String(lastDay).padStart(2, "0")}`,
    daysInMonth: lastDay,
    firstWeekday: new Date(Date.UTC(y, m - 1, 1)).getUTCDay(),
  };
}

function shiftMonth(monthStr, delta) {
  const [y, m] = monthStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatMonthLabel(monthStr) {
  const [y, m] = monthStr.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, 1))
  );
}

function getWeekDates(centerDateStr) {
  const [y, m, d] = centerDateStr.split("-").map(Number);
  const center = new Date(Date.UTC(y, m - 1, d));
  const list = [];
  for (let i = -3; i <= 3; i += 1) {
    const dt = new Date(Date.UTC(center.getUTCFullYear(), center.getUTCMonth(), center.getUTCDate() + i));
    list.push({
      date: dt.toISOString().slice(0, 10),
      dayNum: dt.getUTCDate(),
      weekday: new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(dt),
    });
  }
  return list;
}

export default function CalendarPage() {
  const { getCsrfToken } = useAuth();
  const todayStr = getTodayString();

  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [activeMonth, setActiveMonth] = useState(todayStr.slice(0, 7));
  const [mobileView, setMobileView] = useState("agenda"); // 'agenda' | 'month'

  const [rangeData, setRangeData] = useState({ days: {}, goals: [] });
  const [dayData, setDayData] = useState(null);
  const [isLoadingDay, setIsLoadingDay] = useState(true);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  // Calendar Event Modal State
  const [showEventModal, setShowEventModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [evTitle, setEvTitle] = useState("");
  const [evDate, setEvDate] = useState(todayStr);
  const [evStartTime, setEvStartTime] = useState("");
  const [evCategory, setEvCategory] = useState("event");
  const [evNote, setEvNote] = useState("");
  const [evIsYearly, setEvIsYearly] = useState(false);
  const [isSavingEvent, setIsSavingEvent] = useState(false);
  const [eventFormError, setEventFormError] = useState(null);

  const loadRange = useCallback(async (signal) => {
    const bounds = getMonthBounds(activeMonth);
    try {
      const data = await fetchCalendarRange(bounds.start, bounds.end, signal);
      if (!signal?.aborted) {
        setRangeData(data || { days: {}, goals: [] });
      }
    } catch {
      // Non-blocking range summary
    }
  }, [activeMonth]);

  const loadDay = useCallback(async (signal) => {
    setIsLoadingDay(true);
    setError(null);
    try {
      const data = await fetchCalendarDay(selectedDate, signal);
      if (!signal?.aborted) {
        setDayData(data);
      }
    } catch (err) {
      if (err.name === "AbortError" || signal?.aborted) return;
      setError(err?.message || "Failed to load day agenda.");
    } finally {
      if (!signal?.aborted) {
        setIsLoadingDay(false);
      }
    }
  }, [selectedDate]);

  useEffect(() => {
    const controller = new AbortController();
    loadRange(controller.signal);
    return () => controller.abort();
  }, [loadRange]);

  useEffect(() => {
    const controller = new AbortController();
    loadDay(controller.signal);
    return () => controller.abort();
  }, [loadDay]);

  const handleSelectDate = (dateStr) => {
    setSelectedDate(dateStr);
    const nextMonth = dateStr.slice(0, 7);
    if (nextMonth !== activeMonth) setActiveMonth(nextMonth);
  };

  const handleHabitLog = async (habit, nextCount, nextStatus) => {
    setBusyId(habit.id);
    try {
      const csrf = await getCsrfToken();
      await logTaskCompletion(
        habit.id,
        { date: selectedDate, completedCount: nextCount, status: nextStatus },
        csrf
      );
      await Promise.all([loadDay(), loadRange()]);
    } finally {
      setBusyId(null);
    }
  };

  const handleTaskToggle = async (task) => {
    setBusyId(task.id);
    try {
      const csrf = await getCsrfToken();
      if (task.status === "completed") {
        await reopenTask(task.id, { csrfToken: csrf });
      } else {
        await completeTask(task.id, { csrfToken: csrf });
      }
      await Promise.all([loadDay(), loadRange()]);
    } finally {
      setBusyId(null);
    }
  };

  const handleRevisionReview = async (revId, days) => {
    setBusyId(revId);
    try {
      const csrf = await getCsrfToken();
      await reviewRevisionItem(revId, { nextIntervalDays: days, date: selectedDate }, csrf);
      await Promise.all([loadDay(), loadRange()]);
    } finally {
      setBusyId(null);
    }
  };

  const openCreateEventModal = () => {
    setEditingEvent(null);
    setEvTitle("");
    setEvDate(selectedDate);
    setEvStartTime("");
    setEvCategory("event");
    setEvNote("");
    setEvIsYearly(false);
    setEventFormError(null);
    setShowEventModal(true);
  };

  const openEditEventModal = (ev) => {
    setEditingEvent(ev);
    setEvTitle(ev.title || "");
    setEvDate(ev.eventDate || selectedDate);
    setEvStartTime(ev.startTime || "");
    setEvCategory(ev.category || "event");
    setEvNote(ev.note || "");
    setEvIsYearly(Boolean(ev.isYearly));
    setEventFormError(null);
    setShowEventModal(true);
  };

  const handleEventCategorySelect = (cat) => {
    setEvCategory(cat);
    if (!editingEvent) {
      setEvIsYearly(cat === "birthday");
    }
  };

  const handleSaveEvent = async (e) => {
    e.preventDefault();
    const trimmed = evTitle.trim();
    if (!trimmed) {
      setEventFormError("Title is required.");
      return;
    }
    setIsSavingEvent(true);
    setEventFormError(null);
    try {
      const csrf = await getCsrfToken();
      const payload = {
        title: trimmed,
        eventDate: evDate,
        startTime: evStartTime || null,
        category: evCategory,
        note: evNote.trim() || null,
        isYearly: evIsYearly,
      };
      if (editingEvent) {
        await updateCalendarEvent(editingEvent.id, payload, csrf);
      } else {
        await createCalendarEvent(payload, csrf);
      }
      setShowEventModal(false);
      await Promise.all([loadDay(), loadRange()]);
    } catch (err) {
      setEventFormError(err?.message || "Failed to save event.");
    } finally {
      setIsSavingEvent(false);
    }
  };

  const handleDeleteEvent = async (evId) => {
    setBusyId(evId);
    try {
      const csrf = await getCsrfToken();
      await deleteCalendarEvent(evId, csrf);
      await Promise.all([loadDay(), loadRange()]);
    } finally {
      setBusyId(null);
    }
  };

  const monthBounds = useMemo(() => getMonthBounds(activeMonth), [activeMonth]);
  const weekStrip = useMemo(() => getWeekDates(selectedDate), [selectedDate]);
  const monthCells = useMemo(() => {
    const cells = [];
    for (let i = 0; i < monthBounds.firstWeekday; i += 1) {
      cells.push(null);
    }
    for (let d = 1; d <= monthBounds.daysInMonth; d += 1) {
      const dateStr = `${activeMonth}-${String(d).padStart(2, "0")}`;
      cells.push({ day: d, dateStr, summary: rangeData.days?.[dateStr] || null });
    }
    return cells;
  }, [activeMonth, monthBounds, rangeData.days]);

  const activeGoals = dayData?.goals || rangeData.goals || [];

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Compact Active Monthly Goals Strip */}
      {activeGoals.length > 0 && (
        <section
          aria-label="Active Monthly Goals"
          className="rounded-2xl border border-[#E6EAF2] bg-white p-3.5 shadow-xs space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#667085]">
              Active Monthly Goals
            </h2>
            <Link to="/goals" className="text-xs font-semibold text-[#365CF5] hover:underline">
              Manage Goals &rarr;
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {activeGoals.slice(0, 3).map((goal) => {
              const pct = Math.min(100, Math.round(((goal.currentValue || 0) / Math.max(1, goal.targetValue || 1)) * 100));
              return (
                <div key={goal.id} className="rounded-xl border border-[#E6EAF2] bg-[#F7F9FD] p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#111827] truncate">{goal.title}</span>
                    <span className="text-[#2948D8] font-bold shrink-0">{pct}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#E6EAF2] overflow-hidden">
                    <div className="h-full rounded-full bg-[#365CF5]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Mobile View Switcher + Horizontal Week Strip (< md) */}
      <div className="md:hidden space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-xl bg-white border border-[#E6EAF2] p-1">
            <button
              type="button"
              onClick={() => setMobileView("agenda")}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors ${
                mobileView === "agenda" ? "bg-[#365CF5] text-white" : "text-[#667085]"
              }`}
            >
              Day Agenda
            </button>
            <button
              type="button"
              onClick={() => setMobileView("month")}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors ${
                mobileView === "month" ? "bg-[#365CF5] text-white" : "text-[#667085]"
              }`}
            >
              Month
            </button>
          </div>
          <button
            type="button"
            onClick={() => handleSelectDate(todayStr)}
            className="min-h-[36px] rounded-xl border border-[#DCE3EF] bg-white px-3 text-xs font-semibold text-[#365CF5]"
          >
            Today
          </button>
        </div>

        {/* Horizontal 7-Day Strip */}
        <div className="grid grid-cols-7 gap-1 rounded-2xl border border-[#E6EAF2] bg-white p-2 shadow-xs">
          {weekStrip.map((item) => {
            const isSelected = item.date === selectedDate;
            const summary = rangeData.days?.[item.date];
            const hasActivity = summary && (summary.habitsTotal > 0 || summary.tasksDue > 0 || summary.revisionsDue > 0);
            return (
              <button
                key={item.date}
                type="button"
                onClick={() => handleSelectDate(item.date)}
                className={`min-h-[52px] flex flex-col items-center justify-center rounded-xl text-xs transition-colors ${
                  isSelected
                    ? "bg-[#365CF5] text-white font-bold"
                    : "text-[#374151] hover:bg-[#F4F6FB]"
                }`}
              >
                <span className={`text-3xs uppercase ${isSelected ? "text-blue-100" : "text-[#8A94A6]"}`}>
                  {item.weekday}
                </span>
                <span className="text-sm font-bold leading-tight">{item.dayNum}</span>
                {hasActivity && (
                  <span className={`mt-0.5 h-1.5 w-1.5 rounded-full ${isSelected ? "bg-white" : "bg-[#365CF5]"}`} />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Responsive Grid: Month Grid (md+ or mobileView==='month') + Day Agenda */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Month Grid */}
        <div
          className={`${
            mobileView === "month" ? "block" : "hidden"
          } md:block lg:col-span-7 rounded-2xl border border-[#E6EAF2] bg-white p-4 shadow-xs space-y-3`}
        >
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setActiveMonth((m) => shiftMonth(m, -1))}
              className="min-h-[40px] rounded-xl border border-[#DCE3EF] px-3 text-xs font-semibold text-[#374151] hover:bg-[#F4F6FB]"
            >
              &larr; Prev
            </button>
            <h2 className="text-sm sm:text-base font-bold text-[#111827]">
              {formatMonthLabel(activeMonth)}
            </h2>
            <button
              type="button"
              onClick={() => setActiveMonth((m) => shiftMonth(m, 1))}
              className="min-h-[40px] rounded-xl border border-[#DCE3EF] px-3 text-xs font-semibold text-[#374151] hover:bg-[#F4F6FB]"
            >
              Next &rarr;
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-2xs font-bold uppercase text-[#8A94A6]">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {monthCells.map((cell, idx) => {
              if (!cell) return <div key={`empty-${idx}`} className="min-h-[56px]" />;
              const isSelected = cell.dateStr === selectedDate;
              const isToday = cell.dateStr === todayStr;
              const s = cell.summary;
              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() => {
                    handleSelectDate(cell.dateStr);
                    setMobileView("agenda");
                  }}
                  className={`min-h-[56px] flex flex-col items-start justify-between rounded-xl border p-1.5 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? "border-[#365CF5] bg-[#EEF3FF]"
                      : isToday
                      ? "border-[#C7D7FE] bg-[#F7F9FD]"
                      : "border-[#F1F4F9] bg-white hover:bg-[#F7F9FD]"
                  }`}
                >
                  <span className={`text-xs font-bold ${isSelected ? "text-[#2948D8]" : "text-[#111827]"}`}>
                    {cell.day}
                  </span>
                  {s && (
                    <div className="flex items-center gap-1 flex-wrap">
                      {s.habitsTotal > 0 && (
                        <span className="rounded bg-emerald-50 px-1 text-3xs font-semibold text-emerald-700">
                          {s.habitsDone}/{s.habitsTotal}
                        </span>
                      )}
                      {s.tasksDue > 0 && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#365CF5]" title={`${s.tasksDue} tasks`} />
                      )}
                      {s.revisionsDue > 0 && (
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" title={`${s.revisionsDue} revisions`} />
                      )}
                      {(s.eventCategories || []).map((cat) => {
                        const cfg = EVENT_CATEGORIES.find((c) => c.value === cat) || EVENT_CATEGORIES[0];
                        return <span key={cat} className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} title={cfg.label} />;
                      })}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Day Agenda Panel */}
        <div
          className={`${
            mobileView === "agenda" ? "block" : "hidden"
          } md:block lg:col-span-5 rounded-2xl border border-[#E6EAF2] bg-white p-4 shadow-xs space-y-4`}
        >
          <div className="flex items-center justify-between border-b border-[#E6EAF2] pb-2.5 gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#111827]">
                Agenda &middot; {selectedDate}
              </h2>
              {dayData?.summary && (
                <p className="text-2xs text-[#667085]">
                  {dayData.summary.habitsDone || 0}/{dayData.summary.habitsTotal || 0} habits &bull; {dayData.summary.revisionsDue || 0} revisions due
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={openCreateEventModal}
              className="min-h-[40px] rounded-xl bg-[#365CF5] px-3 text-xs font-semibold text-white hover:bg-[#2848D8] transition-colors cursor-pointer shrink-0"
            >
              + Add
            </button>
          </div>

          {isLoadingDay ? (
            <div className="py-8 text-center text-xs text-[#667085]">Loading agenda...</div>
          ) : error ? (
            <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
              {error}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Events */}
              <div className="space-y-2">
                <h3 className="text-2xs font-bold uppercase tracking-wider text-[#667085]">
                  Events
                </h3>
                {(dayData?.events || []).length === 0 ? (
                  <p className="text-xs text-[#8A94A6] italic">No events scheduled.</p>
                ) : (
                  dayData.events.map((ev) => {
                    const catCfg = EVENT_CATEGORIES.find((c) => c.value === ev.category) || EVENT_CATEGORIES[0];
                    return (
                      <div
                        key={ev.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#E6EAF2] bg-[#F7F9FD] p-2.5"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-semibold text-[#111827]">{ev.title}</span>
                            <span className={`rounded-full border px-2 py-0.5 text-3xs font-semibold ${catCfg.badge}`}>
                              {catCfg.label}
                            </span>
                            {ev.isYearly && (
                              <span className="text-3xs text-[#667085]">Yearly</span>
                            )}
                          </div>
                          {(ev.startTime || ev.note) && (
                            <p className="text-3xs text-[#667085] truncate">
                              {ev.startTime ? `${ev.startTime} · ` : ""}{ev.note || ""}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditEventModal(ev)}
                            className="min-h-[34px] rounded-lg px-2 text-xs font-medium text-[#667085] hover:bg-white hover:text-[#111827]"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={busyId === ev.id}
                            onClick={() => handleDeleteEvent(ev.id)}
                            className="min-h-[34px] rounded-lg px-2 text-xs font-medium text-rose-600 hover:bg-rose-50"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Habits */}
              <div className="space-y-2">
                <h3 className="text-2xs font-bold uppercase tracking-wider text-[#667085]">
                  Scheduled Habits
                </h3>
                {(dayData?.habits || []).length === 0 ? (
                  <p className="text-xs text-[#8A94A6] italic">No habits scheduled for this date.</p>
                ) : (
                  dayData.habits.map((h) => {
                    const target = h.targetCount || 1;
                    const count = h.completedCount || 0;
                    const isDone = Boolean(h.isDoneToday);
                    return (
                      <div
                        key={h.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#E6EAF2] bg-[#F7F9FD] p-2.5"
                      >
                        <div className="min-w-0">
                          <p className={`text-xs font-semibold truncate ${isDone ? "line-through text-emerald-800" : "text-[#111827]"}`}>
                            {h.title}
                          </p>
                          <p className="text-3xs text-[#667085]">
                            {h.startTime ? `${h.startTime}${h.endTime ? `–${h.endTime}` : ""} · ` : ""}
                            {target > 1 ? `${count}/${target}` : (isDone ? "Completed" : "Pending")}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {target > 1 && !isDone && (
                            <button
                              type="button"
                              disabled={busyId === h.id}
                              onClick={() => handleHabitLog(h, Math.min(target, count + 1))}
                              className="min-h-[38px] rounded-lg border border-[#C7D7FE] bg-white px-2.5 text-xs font-bold text-[#2948D8]"
                            >
                              +1
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyId === h.id}
                            onClick={() => handleHabitLog(h, isDone ? 0 : target, isDone ? "pending" : "done")}
                            className={`min-h-[38px] rounded-lg px-3 text-xs font-semibold text-white ${
                              isDone ? "bg-emerald-600" : "bg-[#365CF5]"
                            }`}
                          >
                            {isDone ? "Done ✓" : "Done"}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* One-off Tasks */}
              <div className="space-y-2">
                <h3 className="text-2xs font-bold uppercase tracking-wider text-[#667085]">
                  Tasks Due
                </h3>
                {(dayData?.oneOffTasks || []).length === 0 ? (
                  <p className="text-xs text-[#8A94A6] italic">No one-off tasks due.</p>
                ) : (
                  dayData.oneOffTasks.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#E6EAF2] bg-white p-2.5"
                    >
                      <span className={`text-xs font-medium truncate ${t.status === "completed" ? "line-through text-[#8A94A6]" : "text-[#111827]"}`}>
                        {t.title}
                      </span>
                      <button
                        type="button"
                        disabled={busyId === t.id}
                        onClick={() => handleTaskToggle(t)}
                        className="min-h-[36px] rounded-lg border border-[#DCE3EF] px-2.5 text-xs font-semibold text-[#374151] hover:bg-[#F4F6FB]"
                      >
                        {t.status === "completed" ? "Reopen" : "Complete"}
                      </button>
                    </div>
                  ))
                )}
              </div>

              {/* Revisions Due */}
              <div className="space-y-2">
                <h3 className="text-2xs font-bold uppercase tracking-wider text-[#667085]">
                  Revisions Due
                </h3>
                {(dayData?.revisions || []).length === 0 ? (
                  <p className="text-xs text-[#8A94A6] italic">No revisions due.</p>
                ) : (
                  dayData.revisions.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#E6EAF2] bg-white p-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#111827] truncate">{r.title}</p>
                        {r.subject && <p className="text-3xs text-[#667085]">{r.subject}</p>}
                      </div>
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => handleRevisionReview(r.id, 7)}
                        className="min-h-[36px] rounded-lg bg-[#EEF3FF] border border-[#C7D7FE] px-2.5 text-xs font-semibold text-[#2948D8]"
                      >
                        +7d
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit Event Modal / Bottom Sheet */}
      {showEventModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingEvent ? "Edit Event" : "Add Calendar Event"}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/40 backdrop-blur-xs sm:p-4"
        >
          <div className="w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-white p-5 shadow-xl border border-[#E6EAF2] space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#111827]">
                {editingEvent ? "Edit Event" : "Add Calendar Event"}
              </h2>
              <button
                type="button"
                onClick={() => setShowEventModal(false)}
                className="min-h-[40px] min-w-[40px] rounded-xl text-[#667085] hover:bg-[#F4F6FB]"
                aria-label="Close event dialog"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveEvent} className="space-y-3">
              <div>
                <label htmlFor="cal-event-title" className="block text-xs font-semibold text-[#111827] mb-1">
                  Title
                </label>
                <input
                  id="cal-event-title"
                  type="text"
                  value={evTitle}
                  onChange={(e) => setEvTitle(e.target.value)}
                  placeholder="Event or occasion title"
                  maxLength={200}
                  required
                  className="w-full min-h-[44px] rounded-xl border border-[#DCE3EF] px-3 text-sm text-[#111827]"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#111827] mb-1">Category</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {EVENT_CATEGORIES.map((cat) => (
                    <button
                      key={cat.value}
                      type="button"
                      onClick={() => handleEventCategorySelect(cat.value)}
                      className={`min-h-[40px] rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                        evCategory === cat.value
                          ? "bg-[#EEF3FF] border-[#365CF5] text-[#2948D8]"
                          : "bg-[#F7F9FD] border-[#E6EAF2] text-[#667085]"
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="cal-event-date" className="block text-xs font-semibold text-[#111827] mb-1">
                    Date
                  </label>
                  <input
                    id="cal-event-date"
                    type="date"
                    value={evDate}
                    onChange={(e) => setEvDate(e.target.value)}
                    required
                    className="w-full min-h-[44px] rounded-xl border border-[#DCE3EF] px-2.5 text-xs text-[#111827]"
                  />
                </div>
                <div>
                  <label htmlFor="cal-event-time" className="block text-xs font-semibold text-[#111827] mb-1">
                    Start time (optional)
                  </label>
                  <input
                    id="cal-event-time"
                    type="time"
                    value={evStartTime}
                    onChange={(e) => setEvStartTime(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#DCE3EF] px-2.5 text-xs text-[#111827]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="cal-event-note" className="block text-xs font-semibold text-[#111827] mb-1">
                  Note (optional)
                </label>
                <textarea
                  id="cal-event-note"
                  rows={2}
                  value={evNote}
                  onChange={(e) => setEvNote(e.target.value)}
                  placeholder="Optional note"
                  maxLength={2000}
                  className="w-full rounded-xl border border-[#DCE3EF] px-3 py-2 text-xs text-[#111827]"
                />
              </div>

              <label className="flex items-center gap-2.5 min-h-[40px] text-xs font-medium text-[#374151] cursor-pointer">
                <input
                  type="checkbox"
                  checked={evIsYearly}
                  onChange={(e) => setEvIsYearly(e.target.checked)}
                  className="h-4 w-4 rounded border-[#DCE3EF] text-[#365CF5]"
                />
                <span>Repeat every year</span>
              </label>

              {eventFormError && (
                <p role="alert" className="text-xs text-rose-600">{eventFormError}</p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEventModal(false)}
                  className="min-h-[44px] rounded-xl border border-[#DCE3EF] px-4 text-xs font-semibold text-[#374151]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEvent}
                  className="min-h-[44px] rounded-xl bg-[#365CF5] px-4 text-xs font-semibold text-white hover:bg-[#2848D8]"
                >
                  {isSavingEvent ? "Saving..." : "Save Event"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
