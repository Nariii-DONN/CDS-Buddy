import React, { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Copy,
  Flame,
  Lock,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { TIMETABLE_SUBJECTS, WEEKDAYS, emptyTimetable } from "./data";
import {
  computeAttendanceStats,
  diffDateKeys,
  formatBoxDate,
  formatShortDate,
  getLocalDateKey,
  getWeekdayForDateKey,
  inferPreparationStartDate,
  normalizeDailyLogs,
  parseDateKey,
  shiftDateKey,
  uid,
} from "./utils";

const SUBJECT_COLORS = {
  English: "#62c4d9",
  GK: "#e6b85c",
  Mathematics: "#c6ed67",
  Revision: "#b39ddb",
  "Mock Test": "#ff8b72",
  Other: "#8ea396",
};

const JS_DAY_TO_NAME = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function getTodayName() {
  return JS_DAY_TO_NAME[new Date().getDay()];
}

export function normalizeTimetable(raw) {
  const base = emptyTimetable();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  for (const day of WEEKDAYS) {
    if (!Array.isArray(raw[day])) continue;
    base[day] = raw[day]
      .filter((s) => s && typeof s === "object" && typeof s.start === "string" && typeof s.end === "string")
      .map((s) => ({
        id: s.id || uid(),
        start: s.start,
        end: s.end,
        subject: TIMETABLE_SUBJECTS.includes(s.subject) ? s.subject : "Other",
        topic: typeof s.topic === "string" ? s.topic : "",
        notes: typeof s.notes === "string" ? s.notes : "",
      }));
  }
  return base;
}

function toMinutes(hhmm) {
  if (typeof hhmm !== "string") return null;
  const m = hhmm.match(/^(\d{2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export function slotDurationMinutes(slot) {
  const s = toMinutes(slot?.start);
  const e = toMinutes(slot?.end);
  if (s === null || e === null || e <= s) return 0;
  return e - s;
}

export function formatMinutes(total) {
  if (!total || total <= 0) return "0h";
  if (total < 60) return `${total}m`;
  const h = total / 60;
  return Number.isInteger(h) ? `${h}h` : `${Number(h.toFixed(1))}h`;
}

export function formatClock(hhmm) {
  const m = toMinutes(hhmm);
  if (m === null) return hhmm || "";
  const h24 = Math.floor(m / 60);
  const min = String(m % 60).padStart(2, "0");
  const period = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  return `${h12}:${min} ${period}`;
}

export function sortSlots(slots) {
  return [...slots].sort((a, b) => (toMinutes(a.start) ?? 0) - (toMinutes(b.start) ?? 0));
}

function buildStarterTimetable() {
  const mk = (start, end, subject, topic, notes = "") => ({
    id: uid(),
    start,
    end,
    subject,
    topic,
    notes,
  });
  return {
    Monday: [
      mk("06:30", "08:00", "Mathematics", "Arithmetic — concepts & drills"),
      mk("10:00", "11:30", "English", "Grammar foundations & spotting errors"),
      mk("17:00", "18:30", "GK", "Modern India & National Movement"),
    ],
    Tuesday: [
      mk("06:30", "08:00", "Mathematics", "Algebra & quadratic equations"),
      mk("10:00", "11:30", "GK", "Indian Polity & Constitution"),
      mk("17:00", "18:00", "English", "Synonyms, antonyms & idioms"),
    ],
    Wednesday: [
      mk("06:30", "08:00", "Mathematics", "Trigonometry & identities"),
      mk("10:00", "11:30", "GK", "Geography — Indian physiography"),
      mk("17:00", "18:30", "English", "Reading comprehension & cloze test"),
    ],
    Thursday: [
      mk("06:30", "08:00", "Mathematics", "Geometry — triangles & circles"),
      mk("10:00", "11:30", "GK", "General Science — Physics & Chemistry"),
      mk("17:00", "18:00", "English", "Active/passive & direct/indirect speech"),
    ],
    Friday: [
      mk("06:30", "08:00", "Mathematics", "Mensuration & Statistics"),
      mk("10:00", "11:30", "GK", "Economy & Current Affairs / Defence"),
      mk("17:00", "18:00", "Revision", "Weekly formulas & vocabulary review"),
    ],
    Saturday: [
      mk("09:00", "11:00", "Mock Test", "Full subject PYQ practice test"),
      mk("14:00", "16:00", "Revision", "Error analysis & weak topics"),
    ],
    Sunday: [
      mk("10:00", "11:30", "Revision", "Weekly GK & current affairs recap"),
    ],
  };
}

export default function Timetable({
  timetable,
  onChange,
  dailyLogs,
  onChangeLogs,
  preparationStartDate,
  onRequestStartPrep,
  todayKey: todayKeyProp,
  isTodayCutoffPassed = false,
  focusTodayToken,
  notify,
}) {
  const todayKey = todayKeyProp || getLocalDateKey();
  const today = getWeekdayForDateKey(todayKey);
  const safe = useMemo(() => normalizeTimetable(timetable), [timetable]);
  const safeLogs = useMemo(() => normalizeDailyLogs(dailyLogs), [dailyLogs]);
  const effectiveStart = useMemo(
    () =>
      parseDateKey(preparationStartDate)
        ? preparationStartDate
        : inferPreparationStartDate(safeLogs, todayKey),
    [preparationStartDate, safeLogs, todayKey]
  );
  const isPrepStarted = Boolean(effectiveStart);

  const [viewMode, setViewMode] = useState("week"); // "week" | "day"
  const [selectedDay, setSelectedDay] = useState(today);
  const [logDate, setLogDate] = useState(todayKey);
  const [stripPage, setStripPage] = useState(null);

  useEffect(() => {
    if (!focusTodayToken) return;
    setLogDate(todayKey);
    setSelectedDay(today);
    setStripPage(null);
    setViewMode("day");
  }, [focusTodayToken, todayKey, today]);

  useEffect(() => {
    if (logDate > todayKey) {
      setLogDate(todayKey);
      setSelectedDay(getWeekdayForDateKey(todayKey));
      setStripPage(null);
    } else if (effectiveStart && logDate < effectiveStart) {
      setLogDate(effectiveStart);
      setSelectedDay(getWeekdayForDateKey(effectiveStart));
      setStripPage(null);
    }
  }, [effectiveStart, logDate, todayKey]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null); // { day, id } | null
  const [form, setForm] = useState({
    day: today,
    start: "06:30",
    end: "08:00",
    subject: "Mathematics",
    topic: "",
  });

  const [copySource, setCopySource] = useState(null); // weekday string | null
  const [copyTargets, setCopyTargets] = useState([]);
  const [copyReplace, setCopyReplace] = useState(false);

  useEffect(() => {
    if (!modalOpen && !copySource) return;
    const onKey = (e) => {
      if (e.key === "Escape") {
        setModalOpen(false);
        setCopySource(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalOpen, copySource]);

  const stats = useMemo(() => {
    const bySubject = Object.fromEntries(TIMETABLE_SUBJECTS.map((s) => [s, 0]));
    let totalMinutes = 0;
    let totalSlots = 0;
    for (const day of WEEKDAYS) {
      for (const slot of safe[day]) {
        const mins = slotDurationMinutes(slot);
        totalMinutes += mins;
        totalSlots += 1;
        bySubject[slot.subject] = (bySubject[slot.subject] || 0) + mins;
      }
    }
    return { totalMinutes, totalSlots, bySubject };
  }, [safe]);

  function openAdd(day) {
    setEditing(null);
    setForm({
      day: day || selectedDay || today,
      start: "06:30",
      end: "08:00",
      subject: "Mathematics",
      topic: "",
    });
    setModalOpen(true);
  }

  function openEdit(day, slot) {
    setEditing({ day, id: slot.id });
    setForm({
      day,
      start: slot.start,
      end: slot.end,
      subject: slot.subject,
      topic: slot.topic || "",
    });
    setModalOpen(true);
  }

  function handleSaveSlot(e) {
    e.preventDefault();
    const s = toMinutes(form.start);
    const en = toMinutes(form.end);
    if (s === null || en === null) {
      return notify("Please select valid start and end times.");
    }
    if (en <= s) {
      return notify("End time must be after start time.");
    }

    const updatedSlot = {
      id: editing ? editing.id : uid(),
      start: form.start,
      end: form.end,
      subject: form.subject,
      topic: form.topic.trim(),
    };

    const next = normalizeTimetable(safe);
    if (editing) {
      next[editing.day] = next[editing.day].filter((x) => x.id !== editing.id);
    }
    next[form.day] = sortSlots([...next[form.day], updatedSlot]);
    onChange(next);
    setModalOpen(false);
    setEditing(null);
    notify(editing ? "Study slot updated" : `Added to ${form.day}`);
  }

  function handleDeleteSlot(day, id) {
    const next = normalizeTimetable(safe);
    next[day] = next[day].filter((x) => x.id !== id);
    onChange(next);
    notify("Study slot removed");
  }

  function handleClearDay(day) {
    if (!safe[day].length) return;
    if (!confirm(`Remove all ${safe[day].length} study slots from ${day}?`)) return;
    const next = normalizeTimetable(safe);
    next[day] = [];
    onChange(next);
    notify(`Cleared ${day}`);
  }

  function openCopy(day) {
    setCopySource(day);
    setCopyTargets([]);
    setCopyReplace(false);
  }

  function toggleCopyTarget(day) {
    setCopyTargets((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  }

  function handleConfirmCopy(e) {
    e.preventDefault();
    if (!copySource || !copyTargets.length) {
      return notify("Select at least one target day.");
    }
    const sourceSlots = safe[copySource];
    const next = normalizeTimetable(safe);
    for (const targetDay of copyTargets) {
      const clones = sourceSlots.map((slot) => ({ ...slot, id: uid() }));
      next[targetDay] = sortSlots(copyReplace ? clones : [...next[targetDay], ...clones]);
    }
    onChange(next);
    notify(`Copied ${copySource} to ${copyTargets.length} day${copyTargets.length > 1 ? "s" : ""}`);
    setCopySource(null);
  }

  function handleLoadStarter() {
    if (stats.totalSlots > 0 && !confirm("Replace your current timetable with the starter CDS study plan?")) {
      return;
    }
    onChange(buildStarterTimetable());
    notify("Starter CDS timetable loaded — edit any slot freely");
  }

  const visibleDays = viewMode === "day" ? [selectedDay] : WEEKDAYS;

  const logWeekday = getWeekdayForDateKey(logDate);
  const logEntry = safeLogs[logDate] || {
    status: "",
    autoMarked: false,
    startedAt: 0,
    rating: 0,
    completedSlotIds: [],
    note: "",
    updatedAt: 0,
  };
  const selectedWindowPage = useMemo(() => {
    if (!effectiveStart) return 0;
    const elapsed = Math.max(0, diffDateKeys(effectiveStart, todayKey));
    const maxPage = Math.floor(elapsed / 14);
    const offset = Math.max(0, diffDateKeys(effectiveStart, logDate));
    return Math.min(maxPage, Math.floor(offset / 14));
  }, [effectiveStart, logDate, todayKey]);
  const attendanceStats = useMemo(
    () =>
      computeAttendanceStats(
        safeLogs,
        todayKey,
        effectiveStart,
        stripPage === null ? selectedWindowPage : stripPage
      ),
    [safeLogs, todayKey, effectiveStart, stripPage, selectedWindowPage]
  );

  function updateLog(dateKey, patch) {
    if (!onChangeLogs || !isPrepStarted) return;
    const prev = safeLogs[dateKey] || {
      status: "",
      autoMarked: false,
      startedAt: 0,
      rating: 0,
      completedSlotIds: [],
      note: "",
      updatedAt: 0,
    };
    const nextEntry = { ...prev, ...patch, updatedAt: Date.now() };
    const nextLogs = { ...safeLogs };
    if (!nextEntry.status && !nextEntry.completedSlotIds.length) {
      delete nextLogs[dateKey];
    } else {
      nextLogs[dateKey] = nextEntry;
    }
    onChangeLogs(nextLogs);
  }

  function selectCheckinDate(nextKey) {
    if (nextKey > todayKey) return;
    if (effectiveStart && nextKey < effectiveStart) return;
    setLogDate(nextKey);
    setSelectedDay(getWeekdayForDateKey(nextKey));
    setStripPage(null);
  }

  const STATUS_OPTIONS = [
    ["present", "Present"],
    ["partial", "Partial"],
    ["absent", "Absent"],
  ];

  return (
    <>
      <div className="page-intro">
        <div>
          <div className="eyebrow">WEEKLY STUDY PLAN</div>
          <h2>Timetable</h2>
          <p>Build and edit your weekday schedule subject-wise. Syncs automatically across your devices.</p>
        </div>
        <div className="inline-actions">
          {stats.totalSlots > 0 && (
            <button className="secondary" onClick={handleLoadStarter}>
              <Sparkles size={15} /> Starter plan
            </button>
          )}
          <button className="primary" onClick={() => openAdd(viewMode === "day" ? selectedDay : today)}>
            <Plus size={16} /> Add slot
          </button>
        </div>
      </div>

      <section className="panel att-card">
        <div className="att-head">
          <div>
            <div className="eyebrow">
              DAILY ATTENDANCE{isPrepStarted ? ` · DAY ${attendanceStats.prepDayNumber}` : ""}
            </div>
            <h3>{logDate === todayKey ? `Today · ${logWeekday}` : `${formatShortDate(logDate)} (${logWeekday})`}</h3>
            <div className="att-meta-row">
              {isPrepStarted ? (
                <>
                  <span className="att-lock-note" title="Preparation cannot be cancelled once started">
                    <Lock size={11} /> Started {formatShortDate(effectiveStart)} · Cannot be cancelled
                  </span>
                  {logEntry.startedAt > 0 && (
                    <small className="muted">
                      Started at{" "}
                      {new Date(logEntry.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </small>
                  )}
                  {logEntry.autoMarked && logEntry.status === "absent" && (
                    <span className="att-auto-note">Auto-marked absent at 11:59 PM</span>
                  )}
                  {!logEntry.status && logDate === todayKey && !isTodayCutoffPassed && (
                    <span className="att-deadline-note">Unmarked — auto-marks Absent at 11:59 PM</span>
                  )}
                </>
              ) : (
                <small className="muted">
                  Start preparation once to lock Day 1 and enable daily attendance tracking.
                </small>
              )}
            </div>
          </div>
          <div className="att-date-nav">
            <button
              type="button"
              className="icon-btn att-nav-btn"
              aria-label="Previous day"
              disabled={!isPrepStarted || (effectiveStart ? logDate <= effectiveStart : false)}
              onClick={() => selectCheckinDate(shiftDateKey(logDate, -1))}
            >
              <ChevronLeft size={16} />
            </button>
            <input
              type="date"
              className="att-date-input"
              aria-label="Select attendance date"
              min={effectiveStart || undefined}
              max={todayKey}
              disabled={!isPrepStarted}
              value={logDate}
              onChange={(e) => {
                if (e.target.value) selectCheckinDate(e.target.value);
              }}
            />
            <button
              type="button"
              className="icon-btn att-nav-btn"
              aria-label="Next day"
              disabled={!isPrepStarted || logDate >= todayKey}
              onClick={() => selectCheckinDate(shiftDateKey(logDate, 1))}
            >
              <ChevronRight size={16} />
            </button>
            {isPrepStarted && logDate !== todayKey && (
              <button type="button" className="tt-chip active" onClick={() => selectCheckinDate(todayKey)}>
                Today
              </button>
            )}
          </div>
        </div>

        <div className="att-grid">
          <div className="att-block">
            <small className="att-label">ATTENDANCE</small>
            <div className="att-status-row" role="group" aria-label="Daily attendance status">
              {STATUS_OPTIONS.map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  disabled={!isPrepStarted}
                  aria-pressed={logEntry.status === val}
                  className={`att-status-btn ${val} ${logEntry.status === val ? "active" : ""}`}
                  onClick={() => {
                    const isFinalized = logDate < todayKey || (logDate === todayKey && isTodayCutoffPassed);
                    const isSame = logEntry.status === val;
                    if (isSame && isFinalized) {
                      notify(`Already marked ${label} for ${formatShortDate(logDate)}`);
                      return;
                    }
                    const nextStatus = isSame ? "" : val;
                    updateLog(logDate, {
                      status: nextStatus,
                      autoMarked: false,
                      startedAt: nextStatus === "present" && !logEntry.startedAt ? Date.now() : logEntry.startedAt,
                    });
                    notify(
                      nextStatus
                        ? `Marked ${label} for ${formatShortDate(logDate)}`
                        : "Cleared — will auto-mark Absent at 11:59 PM"
                    );
                  }}
                >
                  {label}
                </button>
              ))}
              {!isPrepStarted && onRequestStartPrep && (
                <button type="button" className="primary" onClick={onRequestStartPrep}>
                  <Play size={14} /> Start preparation
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="att-summary-bar">
          <div className="att-kpi">
            <Flame size={15} className="success" />
            <b>{attendanceStats.streak}</b>
            <small>day streak</small>
          </div>
          <div className="att-kpi present">
            <span className="att-kpi-dot present" />
            <b>{attendanceStats.presentCount}</b>
            <small>present</small>
          </div>
          <div className="att-kpi partial">
            <span className="att-kpi-dot partial" />
            <b>{attendanceStats.partialCount}</b>
            <small>partial</small>
          </div>
          <div className="att-kpi absent">
            <span className="att-kpi-dot absent" />
            <b>{attendanceStats.absentCount}</b>
            <small>absent</small>
          </div>
          <div className="att-strip-wrap">
            {isPrepStarted && attendanceStats.totalPages > 1 && (
              <div className="att-strip-pager" aria-label="Attendance day window">
                <button
                  type="button"
                  className="icon-btn att-strip-nav"
                  aria-label="Previous 14 days"
                  disabled={attendanceStats.windowPage <= 0}
                  onClick={() => setStripPage(Math.max(0, attendanceStats.windowPage - 1))}
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="att-window-label">
                  D{attendanceStats.windowStartDay}–{attendanceStats.windowEndDay}
                </span>
                <button
                  type="button"
                  className="icon-btn att-strip-nav"
                  aria-label="Next 14 days"
                  disabled={attendanceStats.windowPage >= attendanceStats.totalPages - 1}
                  onClick={() =>
                    setStripPage(Math.min(attendanceStats.totalPages - 1, attendanceStats.windowPage + 1))
                  }
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            )}
            <div
              className="att-strip"
              aria-label={
                isPrepStarted
                  ? `Days ${attendanceStats.windowStartDay} to ${attendanceStats.windowEndDay} attendance`
                  : "Attendance calendar starts on Day 1"
              }
            >
              {isPrepStarted
                ? attendanceStats.last14.map((d) => {
                    const { day, month } = formatBoxDate(d.dateKey);
                    const stateLabel = d.isFuture
                      ? "Upcoming"
                      : d.status
                        ? `${d.status[0].toUpperCase()}${d.status.slice(1)}${d.autoMarked ? " (auto-marked at 11:59 PM)" : ""}`
                        : d.isToday
                          ? "Not marked (auto-marks Absent at 11:59 PM)"
                          : "Not marked";
                    const ariaText = `Day ${d.dayNumber} · ${formatShortDate(d.dateKey)}: ${stateLabel}`;
                    return (
                      <button
                        key={d.dateKey}
                        type="button"
                        disabled={d.isFuture}
                        title={ariaText}
                        aria-label={ariaText}
                        aria-pressed={!d.isFuture && d.dateKey === logDate}
                        className={`att-cell ${d.isFuture ? "upcoming" : d.status || "unmarked"} ${d.isToday ? "today" : ""} ${d.dateKey === logDate ? "selected" : ""}`}
                        onClick={() => {
                          if (!d.isFuture) selectCheckinDate(d.dateKey);
                        }}
                      >
                        <span className="att-cell-day">{day}</span>
                        <span className="att-cell-month">{month}</span>
                      </button>
                    );
                  })
                : Array.from({ length: 14 }, (_, idx) => (
                    <button
                      key={`placeholder-${idx}`}
                      type="button"
                      disabled
                      title="Start preparation to begin Day 1"
                      aria-label={`Preparation day ${idx + 1} (not started)`}
                      className="att-cell unmarked"
                    />
                  ))}
            </div>
          </div>
        </div>
      </section>

      <section className="stats">
        <div className="stat-card">
          <div className="stat-icon">
            <Clock3 size={18} />
          </div>
          <small>WEEKLY TOTAL</small>
          <strong>{formatMinutes(stats.totalMinutes)}</strong>
        </div>
        <div className="stat-card">
          <div className="stat-icon" style={{ color: SUBJECT_COLORS.English }}>
            Aa
          </div>
          <small>ENGLISH</small>
          <strong>{formatMinutes(stats.bySubject.English)}</strong>
        </div>
        <div className="stat-card">
          <div className="stat-icon" style={{ color: SUBJECT_COLORS.GK }}>
            ◎
          </div>
          <small>GK</small>
          <strong>{formatMinutes(stats.bySubject.GK)}</strong>
        </div>
        <div className="stat-card">
          <div className="stat-icon" style={{ color: SUBJECT_COLORS.Mathematics }}>
            ∑
          </div>
          <small>MATHEMATICS</small>
          <strong>{formatMinutes(stats.bySubject.Mathematics)}</strong>
        </div>
      </section>

      <div className="tt-toolbar">
        <div className="tt-view-toggle" role="group" aria-label="Timetable view mode">
          <button
            type="button"
            aria-pressed={viewMode === "week"}
            className={viewMode === "week" ? "active" : ""}
            onClick={() => setViewMode("week")}
          >
            Week
          </button>
          <button
            type="button"
            aria-pressed={viewMode === "day"}
            className={viewMode === "day" ? "active" : ""}
            onClick={() => setViewMode("day")}
          >
            Day
          </button>
        </div>
      </div>

      {viewMode === "day" && (
        <div className="tt-day-tabs" role="tablist" aria-label="Select weekday">
          {WEEKDAYS.map((day) => (
            <button
              key={day}
              type="button"
              role="tab"
              aria-selected={selectedDay === day}
              className={`tt-chip ${selectedDay === day ? "active" : ""}`}
              onClick={() => setSelectedDay(day)}
            >
              {day.slice(0, 3)}
              {day === today && <span className="tt-today-dot" title="Today" />}
            </button>
          ))}
        </div>
      )}

      {stats.totalSlots === 0 ? (
        <section className="panel tt-empty-panel">
          <div className="empty">
            <div className="empty-icon">
              <CalendarDays size={22} />
            </div>
            <b>No study timetable yet</b>
            <p>Add your own weekday slots manually, or load a balanced starter CDS IMA plan and customize it.</p>
          </div>
          <div className="inline-actions" style={{ justifyContent: "center" }}>
            <button className="primary" onClick={() => openAdd(today)}>
              <Plus size={16} /> Add first slot
            </button>
            <button className="secondary" onClick={handleLoadStarter}>
              <Sparkles size={15} /> Load starter CDS plan
            </button>
          </div>
        </section>
      ) : (
        <section className={viewMode === "week" ? "tt-grid" : "tt-day-single"}>
          {visibleDays.map((day) => {
            const daySlots = sortSlots(safe[day]);
            const dayMins = daySlots.reduce((sum, s) => sum + slotDurationMinutes(s), 0);
            const isToday = day === today;
            return (
              <div className={`panel tt-day-card ${isToday ? "today" : ""}`} key={day}>
                <div className="tt-day-head">
                  <div>
                    <div className="tt-day-title">
                      <h3>{day}</h3>
                      {isToday && <span className="tt-today-pill">TODAY</span>}
                    </div>
                    <small className="muted">
                      {daySlots.length} slot{daySlots.length === 1 ? "" : "s"} · {formatMinutes(dayMins)}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="icon-btn tt-add-mini"
                    title={`Add slot to ${day}`}
                    aria-label={`Add slot to ${day}`}
                    onClick={() => openAdd(day)}
                  >
                    <Plus size={16} />
                  </button>
                </div>

                {daySlots.length ? (
                  <div className="tt-slots">
                    {daySlots.map((slot) => {
                      const color = SUBJECT_COLORS[slot.subject] || SUBJECT_COLORS.Other;
                      return (
                        <div className="tt-slot" style={{ borderLeftColor: color }} key={slot.id}>
                          <div className="tt-slot-top">
                            <span className="tt-time">
                              {formatClock(slot.start)} – {formatClock(slot.end)}
                            </span>
                            <span className="tt-dur">{formatMinutes(slotDurationMinutes(slot))}</span>
                          </div>
                          <div className="tt-slot-mid">
                            <span className="tt-subj-badge" style={{ color, borderColor: `${color}55` }}>
                              {slot.subject}
                            </span>
                            <div className="tt-slot-actions">
                              <button
                                type="button"
                                className="icon-btn"
                                title="Edit slot"
                                aria-label={`Edit ${slot.subject} slot on ${day}`}
                                onClick={() => openEdit(day, slot)}
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                title="Delete slot"
                                aria-label={`Delete ${slot.subject} slot on ${day}`}
                                onClick={() => handleDeleteSlot(day, slot.id)}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                          {slot.topic && <b className="tt-topic">{slot.topic}</b>}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="tt-day-empty">
                    <small className="muted">Rest day / no slots scheduled</small>
                  </div>
                )}

                {daySlots.length > 0 && (
                  <div className="tt-day-foot">
                    <button type="button" className="ghost" onClick={() => openCopy(day)}>
                      <Copy size={13} /> Copy to…
                    </button>
                    <button type="button" className="ghost tt-clear-btn" onClick={() => handleClearDay(day)}>
                      Clear
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {modalOpen && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <form
            className="panel editor modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tt-modal-title"
            onSubmit={handleSaveSlot}
          >
            <div className="modal-head">
              <div>
                <div className="eyebrow">{editing ? "EDIT STUDY SLOT" : "NEW STUDY SLOT"}</div>
                <h3 id="tt-modal-title">{editing ? "Update timetable slot" : "Add timetable slot"}</h3>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close modal"
                onClick={() => setModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="form-grid">
              <label>
                Weekday
                <select value={form.day} onChange={(e) => setForm((f) => ({ ...f, day: e.target.value }))}>
                  {WEEKDAYS.map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
              </label>
              <label>
                Subject
                <select value={form.subject} onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}>
                  {TIMETABLE_SUBJECTS.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="form-grid">
              <label>
                Start time
                <input
                  type="time"
                  required
                  value={form.start}
                  onChange={(e) => setForm((f) => ({ ...f, start: e.target.value }))}
                />
              </label>
              <label>
                End time
                <input
                  type="time"
                  required
                  value={form.end}
                  onChange={(e) => setForm((f) => ({ ...f, end: e.target.value }))}
                />
              </label>
            </div>

            <label>
              Topic / focus (optional)
              <input
                type="text"
                maxLength={100}
                value={form.topic}
                onChange={(e) => setForm((f) => ({ ...f, topic: e.target.value }))}
                placeholder="e.g. Trigonometry — Identities & PYQs"
              />
            </label>

            <div className="modal-actions">
              <button type="button" className="secondary" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="primary">
                {editing ? "Save changes" : "Add slot"}
              </button>
            </div>
          </form>
        </div>
      )}

      {copySource && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCopySource(null);
          }}
        >
          <form
            className="panel editor modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tt-copy-title"
            onSubmit={handleConfirmCopy}
          >
            <div className="modal-head">
              <div>
                <div className="eyebrow">DUPLICATE SCHEDULE</div>
                <h3 id="tt-copy-title">Copy {copySource} to…</h3>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close modal"
                onClick={() => setCopySource(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="tt-copy-quick">
              <button
                type="button"
                className="tt-chip"
                onClick={() =>
                  setCopyTargets(
                    ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].filter((d) => d !== copySource)
                  )
                }
              >
                Select Mon–Fri
              </button>
              <button
                type="button"
                className="tt-chip"
                onClick={() => setCopyTargets(WEEKDAYS.filter((d) => d !== copySource))}
              >
                Select all other days
              </button>
            </div>

            <div className="topic-list">
              {WEEKDAYS.filter((d) => d !== copySource).map((day) => (
                <label className="topic-check" key={day}>
                  <input
                    type="checkbox"
                    checked={copyTargets.includes(day)}
                    onChange={() => toggleCopyTarget(day)}
                  />
                  <span>{day}</span>
                </label>
              ))}
            </div>

            <label className="topic-check">
              <input
                type="checkbox"
                checked={copyReplace}
                onChange={(e) => setCopyReplace(e.target.checked)}
              />
              <span>Replace existing slots on selected days</span>
            </label>

            <div className="modal-actions">
              <button type="button" className="secondary" onClick={() => setCopySource(null)}>
                Cancel
              </button>
              <button type="submit" className="primary">
                <Copy size={15} /> Copy slots
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
