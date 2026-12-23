import React, { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Copy,
  Flame,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { TIMETABLE_SUBJECTS, WEEKDAYS, emptyTimetable } from "./data";
import {
  computeAttendanceStats,
  formatShortDate,
  getLocalDateKey,
  getWeekdayForDateKey,
  normalizeDailyLogs,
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

export default function Timetable({ timetable, onChange, dailyLogs, onChangeLogs, focusTodayToken, notify }) {
  const todayKey = getLocalDateKey();
  const today = getTodayName();
  const safe = useMemo(() => normalizeTimetable(timetable), [timetable]);
  const safeLogs = useMemo(() => normalizeDailyLogs(dailyLogs), [dailyLogs]);

  const [viewMode, setViewMode] = useState("week"); // "week" | "day"
  const [selectedDay, setSelectedDay] = useState(today);
  const [logDate, setLogDate] = useState(todayKey);

  useEffect(() => {
    if (!focusTodayToken) return;
    setLogDate(todayKey);
    setSelectedDay(today);
    setViewMode("day");
  }, [focusTodayToken, todayKey, today]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null); // { day, id } | null
  const [form, setForm] = useState({
    day: today,
    start: "06:30",
    end: "08:00",
    subject: "Mathematics",
    topic: "",
    notes: "",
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
      notes: "",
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
      notes: slot.notes || "",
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
      notes: form.notes.trim(),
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
    startedAt: 0,
    rating: 0,
    completedSlotIds: [],
    note: "",
    updatedAt: 0,
  };
  const logDaySlots = useMemo(() => sortSlots(safe[logWeekday] || []), [safe, logWeekday]);
  const logCompletedCount = logDaySlots.filter((s) => logEntry.completedSlotIds.includes(s.id)).length;
  const logPct = logDaySlots.length ? Math.round((logCompletedCount / logDaySlots.length) * 100) : 0;
  const attendanceStats = useMemo(() => computeAttendanceStats(safeLogs, todayKey), [safeLogs, todayKey]);

  function updateLog(dateKey, patch) {
    if (!onChangeLogs) return;
    const prev = safeLogs[dateKey] || {
      status: "",
      startedAt: 0,
      rating: 0,
      completedSlotIds: [],
      note: "",
      updatedAt: 0,
    };
    const nextEntry = { ...prev, ...patch, updatedAt: Date.now() };
    const nextLogs = { ...safeLogs };
    if (!nextEntry.status && !nextEntry.rating && !nextEntry.note.trim() && !nextEntry.completedSlotIds.length) {
      delete nextLogs[dateKey];
    } else {
      nextLogs[dateKey] = nextEntry;
    }
    onChangeLogs(nextLogs);
  }

  function toggleSlotDone(dateKey, slotId) {
    const cur = safeLogs[dateKey]?.completedSlotIds || [];
    const exists = cur.includes(slotId);
    const nextIds = exists ? cur.filter((id) => id !== slotId) : [...cur, slotId];
    const patch = { completedSlotIds: nextIds };
    if (!exists && !safeLogs[dateKey]?.status) {
      patch.status = "present";
      patch.startedAt = Date.now();
    }
    updateLog(dateKey, patch);
  }

  function selectCheckinDate(nextKey) {
    if (nextKey > todayKey) return;
    setLogDate(nextKey);
    setSelectedDay(getWeekdayForDateKey(nextKey));
  }

  const STATUS_OPTIONS = [
    ["present", "Present"],
    ["partial", "Partial"],
    ["absent", "Absent"],
  ];

  const RATING_LABELS = {
    1: "Low",
    2: "Fair",
    3: "Okay",
    4: "Good",
    5: "Peak",
  };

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
            <div className="eyebrow">DAILY ATTENDANCE &amp; PERFORMANCE</div>
            <h3>{logDate === todayKey ? `Today · ${logWeekday}` : `${formatShortDate(logDate)} (${logWeekday})`}</h3>
            {logEntry.startedAt > 0 && (
              <small className="muted">
                Started at {new Date(logEntry.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </small>
            )}
          </div>
          <div className="att-date-nav">
            <button
              type="button"
              className="icon-btn att-nav-btn"
              aria-label="Previous day"
              onClick={() => selectCheckinDate(shiftDateKey(logDate, -1))}
            >
              <ChevronLeft size={16} />
            </button>
            <input
              type="date"
              className="att-date-input"
              aria-label="Select attendance date"
              max={todayKey}
              value={logDate}
              onChange={(e) => {
                if (e.target.value) selectCheckinDate(e.target.value);
              }}
            />
            <button
              type="button"
              className="icon-btn att-nav-btn"
              aria-label="Next day"
              disabled={logDate >= todayKey}
              onClick={() => selectCheckinDate(shiftDateKey(logDate, 1))}
            >
              <ChevronRight size={16} />
            </button>
            {logDate !== todayKey && (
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
                  aria-pressed={logEntry.status === val}
                  className={`att-status-btn ${val} ${logEntry.status === val ? "active" : ""}`}
                  onClick={() => {
                    const nextStatus = logEntry.status === val ? "" : val;
                    updateLog(logDate, {
                      status: nextStatus,
                      startedAt: nextStatus === "present" && !logEntry.startedAt ? Date.now() : logEntry.startedAt,
                    });
                    notify(nextStatus ? `Marked ${label} for ${formatShortDate(logDate)}` : "Attendance cleared");
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="att-block">
            <small className="att-label">
              PERFORMANCE {logEntry.rating ? `· ${logEntry.rating}/5 (${RATING_LABELS[logEntry.rating]})` : ""}
            </small>
            <div className="att-rating-row" role="group" aria-label="Daily performance rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-label={`Rate ${n} out of 5 (${RATING_LABELS[n]})`}
                  aria-pressed={logEntry.rating === n}
                  className={`att-star-btn ${logEntry.rating >= n ? "active" : ""}`}
                  onClick={() => updateLog(logDate, { rating: logEntry.rating === n ? 0 : n })}
                >
                  <Star size={16} fill={logEntry.rating >= n ? "currentColor" : "none"} />
                </button>
              ))}
            </div>
          </div>

          <div className="att-block att-note-block">
            <label htmlFor="att-note" className="att-label">
              DAILY NOTE
            </label>
            <input
              id="att-note"
              type="text"
              className="att-note-input"
              maxLength={200}
              value={logEntry.note}
              onChange={(e) => updateLog(logDate, { note: e.target.value })}
              placeholder="e.g. Solved 30 trigonometry PYQs, strong accuracy"
            />
          </div>
        </div>

        <div className="att-checklist-wrap">
          <div className="att-checklist-head">
            <small className="att-label">{logWeekday.toUpperCase()} SLOT COMPLETION</small>
            <small className="muted">
              {logDaySlots.length ? `${logCompletedCount}/${logDaySlots.length} done · ${logPct}%` : "No slots scheduled"}
            </small>
          </div>
          {logDaySlots.length > 0 ? (
            <>
              <div className="progress-track">
                <span style={{ width: `${logPct}%` }} />
              </div>
              <div className="att-slot-checks">
                {logDaySlots.map((slot) => {
                  const checked = logEntry.completedSlotIds.includes(slot.id);
                  const color = SUBJECT_COLORS[slot.subject] || SUBJECT_COLORS.Other;
                  return (
                    <label className={`topic-check att-slot-check ${checked ? "done" : ""}`} key={slot.id}>
                      <input type="checkbox" checked={checked} onChange={() => toggleSlotDone(logDate, slot.id)} />
                      <span className="att-slot-subj" style={{ color }}>
                        {slot.subject}
                      </span>
                      <span className="att-slot-meta">
                        {formatClock(slot.start)}–{formatClock(slot.end)}
                        {slot.topic ? ` · ${slot.topic}` : ""}
                      </span>
                      {checked && <CheckCircle2 size={15} className="success" />}
                    </label>
                  );
                })}
              </div>
            </>
          ) : (
            <small className="muted">
              Add slots for {logWeekday} below to tick off each subject session daily.
            </small>
          )}
        </div>

        <div className="att-summary-bar">
          <div className="att-kpi">
            <Flame size={15} className="success" />
            <b>{attendanceStats.streak}</b>
            <small>day streak</small>
          </div>
          <div className="att-kpi">
            <b>{attendanceStats.presentCount}</b>
            <small>present</small>
          </div>
          <div className="att-kpi">
            <b>{attendanceStats.partialCount}</b>
            <small>partial</small>
          </div>
          <div className="att-kpi">
            <b>{attendanceStats.absentCount}</b>
            <small>absent</small>
          </div>
          <div className="att-kpi">
            <b>{attendanceStats.ratingCount ? `${attendanceStats.avgRating}/5` : "—"}</b>
            <small>avg performance</small>
          </div>
          <div className="att-strip" aria-label="Last 14 days attendance">
            {attendanceStats.last14.map((d) => (
              <button
                key={d.dateKey}
                type="button"
                title={`${formatShortDate(d.dateKey)}: ${d.status || "Not marked"}${d.rating ? ` · ${d.rating}/5` : ""}`}
                aria-label={`${formatShortDate(d.dateKey)}: ${d.status || "Not marked"}`}
                className={`att-cell ${d.status || "empty"} ${d.dateKey === logDate ? "selected" : ""}`}
                onClick={() => selectCheckinDate(d.dateKey)}
              />
            ))}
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
                          {slot.notes && <small className="tt-notes muted">{slot.notes}</small>}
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

            <label>
              Notes (optional)
              <input
                type="text"
                maxLength={160}
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="e.g. Revise short notes + solve 30 questions"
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
