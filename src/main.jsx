import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Cloud,
  Download,
  ExternalLink,
  FileText,
  Home,
  Lock,
  LogOut,
  Play,
  Plus,
  Save,
  Settings,
  Target,
  Trash2,
  Upload,
  Users,
  X,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { syllabus, initialState } from "./data";
import {
  applyAutoAbsent,
  computeAttendanceStats,
  formatShortDate,
  getLocalDateKey,
  getMsUntilNextAttendanceTick,
  inferPreparationStartDate,
  isPastAutoAbsentCutoff,
  normalizeDailyLogs,
  parseAnswerKey,
  parseDateKey,
  scoreTest,
  uid,
} from "./utils";
import {
  MAX_USERS,
  authErrorMessage,
  claimSeat,
  cloudEnabled,
  cloudUpload,
  deleteCurrentAccount,
  deleteUploadedFile,
  getSeatStatus,
  isPasswordUser,
  saveWorkspace,
  signOutUser,
  subscribeWorkspace,
  watchAuth,
} from "./firebase";
import AuthPage from "./AuthPage";
import Timetable, { formatClock, formatMinutes, getTodayName, normalizeTimetable, slotDurationMinutes, sortSlots } from "./Timetable";
import "./style.css";

function normalizeState(raw) {
  if (!raw || typeof raw !== "object") return initialState;
  const dailyLogs = normalizeDailyLogs(raw.dailyLogs);
  const rawStart =
    typeof raw.preparationStartDate === "string" && parseDateKey(raw.preparationStartDate)
      ? raw.preparationStartDate
      : "";
  const preparationStartDate = rawStart || inferPreparationStartDate(dailyLogs);
  const preparationStartedAt =
    typeof raw.preparationStartedAt === "number" && raw.preparationStartedAt > 0
      ? raw.preparationStartedAt
      : preparationStartDate && dailyLogs[preparationStartDate]?.startedAt > 0
        ? dailyLogs[preparationStartDate].startedAt
        : 0;
  return {
    ...initialState,
    ...raw,
    progress: raw.progress && typeof raw.progress === "object" ? raw.progress : {},
    tests: Array.isArray(raw.tests) ? raw.tests : [],
    questions: Array.isArray(raw.questions) ? raw.questions : [],
    papers: Array.isArray(raw.papers) ? raw.papers : [],
    timetable: normalizeTimetable(raw.timetable),
    dailyLogs,
    preparationStartDate,
    preparationStartedAt,
    settings: { ...initialState.settings, ...(raw.settings && typeof raw.settings === "object" ? raw.settings : {}) },
  };
}

function hasWorkspaceContent(d) {
  if (!d || typeof d !== "object") return false;
  const hasTimetable =
    d.timetable &&
    typeof d.timetable === "object" &&
    Object.values(d.timetable).some((arr) => Array.isArray(arr) && arr.length > 0);
  const hasDailyLogs =
    d.dailyLogs && typeof d.dailyLogs === "object" && Object.keys(d.dailyLogs).length > 0;
  return (
    Object.values(d.progress || {}).some(Boolean) ||
    (Array.isArray(d.questions) && d.questions.length > 0) ||
    (Array.isArray(d.tests) && d.tests.length > 0) ||
    (Array.isArray(d.papers) && d.papers.length > 0) ||
    Boolean(hasTimetable) ||
    Boolean(hasDailyLogs) ||
    Boolean(d.preparationStartDate)
  );
}

function readLegacyLocalData() {
  for (const k of ["cds-buddy", "cds-command"]) {
    try {
      const parsed = JSON.parse(localStorage.getItem(k) || "null");
      if (hasWorkspaceContent(parsed)) return normalizeState(parsed);
    } catch {
      // Ignore malformed local storage data.
    }
  }
  return null;
}

function userInitials(user, displayName) {
  if (!user) return "CB";
  const src = (displayName || user.displayName || user.email || "CB").trim();
  const parts = src.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

function App() {
  const [authReady, setAuthReady] = useState(!cloudEnabled);
  const [user, setUser] = useState(null);
  const [displayNameOverride, setDisplayNameOverride] = useState("");
  const [localBypass, setLocalBypass] = useState(!cloudEnabled);
  const [seats, setSeats] = useState({ count: 0, max: MAX_USERS });
  const [syncState, setSyncState] = useState(cloudEnabled ? "syncing" : "local");
  const [lastSyncedAt, setLastSyncedAt] = useState(0);
  const [legacyOffer, setLegacyOffer] = useState(null);
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);

  const [data, setData] = useState(initialState);
  const [ready, setReady] = useState(false);
  const [remoteHydrated, setRemoteHydrated] = useState(!cloudEnabled);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [tab, setTab] = useState("Dashboard");
  const [focusTodayToken, setFocusTodayToken] = useState(0);
  const [expanded, setExpanded] = useState({});
  const [showAdd, setShowAdd] = useState(false);
  const [showStartPrepModal, setShowStartPrepModal] = useState(false);
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [deletePw, setDeletePw] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [activeTest, setActiveTest] = useState(null);
  const [toast, setToast] = useState("");
  const [paper, setPaper] = useState({ title: "", subject: "English", year: "2025", duration: 120 });
  const [draft, setDraft] = useState({ text: "", options: ["", "", "", ""], answer: "A", topic: "" });
  const [keyText, setKeyText] = useState("");
  const [examSetup, setExamSetup] = useState({ subject: "English", paperId: "", duration: 120 });
  const [timer, setTimer] = useState(0);

  const toastRef = useRef(null);
  const saveTimerRef = useRef(null);
  const hasRemoteSnapshotRef = useRef(false);
  const isRemoteUpdateRef = useRef(false);
  const lastAppliedTsRef = useRef(0);
  const authInFlightRef = useRef(false);

  const notify = (m) => {
    setToast(m);
    if (toastRef.current) clearTimeout(toastRef.current);
    toastRef.current = setTimeout(() => setToast(""), 2800);
  };

  useEffect(() => {
    return () => {
      if (toastRef.current) clearTimeout(toastRef.current);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  // Watch Firebase auth state; sign out legacy anonymous sessions so they don't hold seats.
  useEffect(() => {
    if (!cloudEnabled) {
      setAuthReady(true);
      return undefined;
    }
    return watchAuth(async (u) => {
      if (authInFlightRef.current) return;
      if (u && u.isAnonymous) {
        await signOutUser().catch(() => {});
        setUser(null);
        setDisplayNameOverride("");
        setAuthReady(true);
        return;
      }
      if (u) {
        try {
          const seatInfo = await claimSeat(u.uid);
          setSeats(seatInfo);
          setUser(u);
          setDisplayNameOverride(u.displayName || "");
          setLocalBypass(false);
        } catch (err) {
          await signOutUser().catch(() => {});
          setUser(null);
          setDisplayNameOverride("");
          notify(authErrorMessage(err));
        }
      } else {
        setUser(null);
        setDisplayNameOverride("");
        setSeats({ count: 0, max: MAX_USERS });
      }
      setAuthReady(true);
    });
  }, []);

  const storageKey = user ? `cds-buddy:${user.uid}` : "cds-buddy";

  // Load workspace & subscribe to real-time updates scoped strictly to the signed-in user.
  useEffect(() => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    hasRemoteSnapshotRef.current = false;
    isRemoteUpdateRef.current = false;
    lastAppliedTsRef.current = 0;
    setLegacyOffer(null);
    setActiveTest(null);
    setTimer(0);
    setTab("Dashboard");

    // Unauthenticated cloud mode shows AuthPage; no workspace subscription needed.
    if (cloudEnabled && !user && !localBypass) {
      setData(initialState);
      setReady(false);
      setRemoteHydrated(false);
      return undefined;
    }

    // Load local cache immediately for fast first paint and offline startup.
    let cached = null;
    try {
      cached = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (!cached && !user) {
        cached = JSON.parse(localStorage.getItem("cds-command") || "null");
      }
    } catch {
      cached = null;
    }
    setData(cached ? normalizeState(cached) : initialState);

    if (!cloudEnabled || !user) {
      setSyncState("local");
      setRemoteHydrated(true);
      setReady(true);
      return undefined;
    }

    setRemoteHydrated(false);
    setSyncState(online ? "syncing" : "offline");
    setReady(true);

    getSeatStatus()
      .then((s) => setSeats({ count: s.count, max: s.max }))
      .catch(() => {});

    let firstSnap = true;
    const unsub = subscribeWorkspace(
      user.uid,
      (snap) => {
        const isFirst = firstSnap;
        firstSnap = false;
        hasRemoteSnapshotRef.current = true;
        setRemoteHydrated(true);

        if (snap.exists && snap.data) {
          if (snap.updatedAt > lastAppliedTsRef.current || isFirst) {
            lastAppliedTsRef.current = Math.max(lastAppliedTsRef.current, snap.updatedAt);
            isRemoteUpdateRef.current = true;
            setData(normalizeState(snap.data));
          }
          if (snap.hasPendingWrites) {
            setSyncState(navigator.onLine ? "syncing" : "offline");
          } else if (snap.fromCache && !navigator.onLine) {
            setSyncState("offline");
          } else {
            setSyncState("synced");
            setLastSyncedAt(snap.updatedAt || Date.now());
          }
        } else {
          if (isFirst) {
            const legacy = readLegacyLocalData();
            if (legacy) setLegacyOffer(legacy);
          }
          setSyncState(navigator.onLine ? "synced" : "offline");
        }
      },
      (err) => {
        hasRemoteSnapshotRef.current = true;
        setSyncState("error");
        notify(authErrorMessage(err));
      }
    );

    return () => {
      unsub();
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [user?.uid, localBypass]);

  // Persist locally immediately and sync debounced changes to Firestore.
  useEffect(() => {
    if (!ready) return;
    if (cloudEnabled && !user && !localBypass) return;

    try {
      localStorage.setItem(storageKey, JSON.stringify(data));
    } catch {
      // Ignore storage quota errors in restricted browsers.
    }

    if (!cloudEnabled || !user) return;
    if (!hasRemoteSnapshotRef.current) return;
    if (isRemoteUpdateRef.current) {
      isRemoteUpdateRef.current = false;
      return;
    }

    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    setSyncState(navigator.onLine ? "syncing" : "offline");
    saveTimerRef.current = setTimeout(async () => {
      const nextTs = Math.max(Date.now(), lastAppliedTsRef.current + 1);
      lastAppliedTsRef.current = nextTs;
      try {
        await saveWorkspace(user.uid, data, nextTs);
        setSyncState(navigator.onLine ? "synced" : "offline");
        setLastSyncedAt(nextTs);
      } catch (err) {
        setSyncState(navigator.onLine ? "error" : "offline");
        if (navigator.onLine) notify(`Sync failed: ${authErrorMessage(err)}`);
      }
    }, 450);
  }, [data, ready, user?.uid, storageKey, localBypass]);

  // Keep local time aligned to the 11:59 PM auto-absent cutoff and midnight rollover.
  useEffect(() => {
    let timerId = null;
    const scheduleNext = () => {
      if (timerId) clearTimeout(timerId);
      timerId = setTimeout(() => {
        setNowTick(Date.now());
        scheduleNext();
      }, getMsUntilNextAttendanceTick(new Date()));
    };
    scheduleNext();
    const onWake = () => {
      if (document.visibilityState === "visible") {
        setNowTick(Date.now());
        scheduleNext();
      }
    };
    const intervalId = setInterval(() => setNowTick(Date.now()), 60000);
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    return () => {
      if (timerId) clearTimeout(timerId);
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
    };
  }, []);

  // Auto-mark unmarked days as Absent once 11:59 PM local time is reached.
  // Runs only after remote hydration so we never overwrite another device's manual mark.
  useEffect(() => {
    if (!ready || !remoteHydrated) return;
    if (cloudEnabled && !user && !localBypass) return;
    const prepStart = data.preparationStartDate;
    if (!prepStart) return;
    const now = new Date(nowTick);
    const preview = applyAutoAbsent(data.dailyLogs, prepStart, now);
    if (!preview.changed) return;
    setData((d) => {
      if (!d.preparationStartDate) return d;
      const next = applyAutoAbsent(d.dailyLogs, d.preparationStartDate, new Date());
      if (!next.changed) return d;
      return { ...d, dailyLogs: next.logs };
    });
    const currentToday = getLocalDateKey(now);
    if (preview.markedDates.includes(currentToday)) {
      notify("11:59 PM reached — today auto-marked Absent");
    } else if (preview.markedDates.length > 0) {
      notify(
        `Auto-marked ${preview.markedDates.length} missed day${preview.markedDates.length > 1 ? "s" : ""} Absent`
      );
    }
  }, [ready, remoteHydrated, user?.uid, localBypass, data.preparationStartDate, data.dailyLogs, nowTick]);

  useEffect(() => {
    if (!showAdd && !showDeleteAccount && !showStartPrepModal) return;
    const onKey = (e) => {
      if (e.key === "Escape") {
        setShowAdd(false);
        setShowDeleteAccount(false);
        setShowStartPrepModal(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showAdd, showDeleteAccount, showStartPrepModal]);

  useEffect(() => {
    if (!activeTest) return;
    const tick = () => {
      if (activeTest.endsAt) {
        setTimer(Math.max(0, Math.ceil((activeTest.endsAt - Date.now()) / 1000)));
      } else {
        setTimer((t) => Math.max(0, t - 1));
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    const onVis = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [activeTest]);

  useEffect(() => {
    if (activeTest && timer === 0) finishTest();
  }, [timer, activeTest]);

  const allTopics = useMemo(
    () =>
      syllabus.flatMap((s) =>
        s.topics.flatMap(([group, items]) =>
          items.map((item) => ({ id: `${s.id}:${group}:${item}`, subject: s.name, group, item }))
        )
      ),
    []
  );
  const todayKey = useMemo(() => getLocalDateKey(new Date(nowTick)), [nowTick]);
  const isTodayCutoffPassed = isPastAutoAbsentCutoff(new Date(nowTick));
  const safeDailyLogs = useMemo(() => normalizeDailyLogs(data.dailyLogs), [data.dailyLogs]);
  const preparationStartDate = data.preparationStartDate || inferPreparationStartDate(safeDailyLogs, todayKey);
  const isPrepStarted = Boolean(preparationStartDate);
  const todayLog = safeDailyLogs[todayKey] || { status: "", autoMarked: false, rating: 0, completedSlotIds: [] };
  const attStats = useMemo(
    () => computeAttendanceStats(safeDailyLogs, todayKey, preparationStartDate),
    [safeDailyLogs, todayKey, preparationStartDate]
  );
  const done = allTopics.filter((t) => data.progress[t.id]).length;
  const overall = allTopics.length ? Math.round((done / allTopics.length) * 100) : 0;
  const subjectStats = syllabus.map((s) => {
    const ts = allTopics.filter((t) => t.subject === s.name);
    const n = ts.filter((t) => data.progress[t.id]).length;
    return { name: s.name, done: n, total: ts.length, pct: Math.round((n / ts.length) * 100) };
  });

  function toggleTopic(id) {
    setData((d) => ({ ...d, progress: { ...d.progress, [id]: !d.progress[id] } }));
  }

  async function uploadFile(file) {
    if (!file) return;
    try {
      let extra = {};
      if (cloudEnabled && user) {
        extra = await cloudUpload(user.uid, file);
      }
      const p = { id: uid(), name: file.name, size: file.size, addedAt: Date.now(), type: file.type, ...extra };
      setData((d) => ({ ...d, papers: [...d.papers, p] }));
      notify(cloudEnabled && user ? "Paper uploaded and synced" : "Paper metadata saved locally");
    } catch (e) {
      notify(authErrorMessage(e));
    }
  }

  function addQuestion() {
    if (!draft.text.trim() || draft.options.some((x) => !x.trim())) {
      return notify("Enter the question and all four options.");
    }
    const assigned = data.papers.find((p) => p.id === examSetup.paperId && p.title);
    const q = {
      id: uid(),
      paperId: assigned ? assigned.id : null,
      subject: assigned ? assigned.subject : paper.subject,
      topic: draft.topic.trim(),
      text: draft.text.trim(),
      options: draft.options.map((x) => x.trim()),
      correctAnswer: draft.answer,
    };
    setData((d) => ({ ...d, questions: [...d.questions, q] }));
    setDraft({ text: "", options: ["", "", "", ""], answer: "A", topic: "" });
    notify("Question saved");
  }

  function createPaper(e) {
    e?.preventDefault();
    if (!paper.title.trim()) return notify("Enter a paper title.");
    const dur = Math.max(1, Math.min(240, Math.round(Number(paper.duration) || 120)));
    const p = {
      id: uid(),
      title: paper.title.trim(),
      subject: paper.subject,
      year: String(paper.year || new Date().getFullYear()).trim(),
      duration: dur,
      addedAt: Date.now(),
    };
    setData((d) => ({ ...d, papers: [...d.papers, p] }));
    setExamSetup((x) => ({ ...x, paperId: p.id, subject: p.subject, duration: dur }));
    setPaper({ ...paper, title: "", duration: dur });
    setShowAdd(false);
    notify("Paper created");
  }

  function finishTest() {
    if (!activeTest) return;
    const t = { ...activeTest, finishedAt: Date.now() };
    setData((d) => ({ ...d, tests: [t, ...d.tests] }));
    setActiveTest(null);
    setTimer(0);
    setTab("Results");
    notify("Examination submitted");
  }

  function startTest() {
    const dur = Math.round(Number(examSetup.duration));
    if (!Number.isFinite(dur) || dur < 1 || dur > 240) {
      return notify("Enter a duration between 1 and 240 minutes.");
    }
    const qs = data.questions.filter(
      (q) => q.subject === examSetup.subject && (!examSetup.paperId || q.paperId === examSetup.paperId)
    );
    if (!qs.length) return notify("No questions found. Add questions manually first.");
    const t = {
      id: uid(),
      subject: examSetup.subject,
      paperId: examSetup.paperId,
      questionIds: qs.map((q) => q.id),
      answers: {},
      startedAt: Date.now(),
      endsAt: Date.now() + dur * 60 * 1000,
    };
    setActiveTest(t);
    setTimer(dur * 60);
    setTab("Exam");
  }

  async function handleSignOut() {
    if (activeTest && !confirm("You have an exam in progress. Sign out anyway?")) return;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      if (cloudEnabled && user && navigator.onLine) {
        const flush = saveWorkspace(user.uid, data, Math.max(Date.now(), lastAppliedTsRef.current + 1));
        const timeout = new Promise((resolve) => setTimeout(resolve, 2000));
        await Promise.race([flush.catch(() => {}), timeout]);
      }
    }
    await signOutUser().catch(() => {});
    setUser(null);
    setDisplayNameOverride("");
    setLocalBypass(false);
  }

  async function handleDeleteAccount(e) {
    e.preventDefault();
    setDeleteError("");
    setDeleteBusy(true);
    try {
      const uidToClear = user?.uid;
      await deleteCurrentAccount(deletePw);
      if (uidToClear) localStorage.removeItem(`cds-buddy:${uidToClear}`);
      setShowDeleteAccount(false);
      setDeletePw("");
      setUser(null);
      notify("Account deleted and seat freed");
    } catch (err) {
      setDeleteError(authErrorMessage(err));
    } finally {
      setDeleteBusy(false);
    }
  }

  async function handleImportLegacy() {
    if (!legacyOffer) return;
    setData(normalizeState(legacyOffer));
    setLegacyOffer(null);
    notify("Local data imported and queued for cloud sync");
  }

  if (!authReady) {
    return (
      <div className="loading">
        <img src="/logo.png" alt="CDS Buddy logo" className="brand-logo loading-logo" />
        Initialising CDS Buddy…
      </div>
    );
  }

  if (!user && !localBypass) {
    return (
      <>
        <AuthPage
          onContinueLocal={() => setLocalBypass(true)}
          onAuthStart={() => {
            authInFlightRef.current = true;
          }}
          onAuthEnd={(res) => {
            authInFlightRef.current = false;
            if (res?.user) {
              setSeats(res.seats || { count: 1, max: MAX_USERS });
              setUser(res.user);
              setDisplayNameOverride(res.displayName || res.user.displayName || "");
              setLocalBypass(false);
              setAuthReady(true);
            }
          }}
        />
        {toast && <div className="toast">{toast}</div>}
      </>
    );
  }

  if (!ready) {
    return (
      <div className="loading">
        <img src="/logo.png" alt="CDS Buddy logo" className="brand-logo loading-logo" />
        Loading your workspace…
      </div>
    );
  }

  const activeQuestions = activeTest
    ? activeTest.questionIds.map((id) => data.questions.find((q) => q.id === id)).filter(Boolean)
    : [];
  const resultFor = (t) => scoreTest(t, data.questions, {});
  const fmtTime = (s) =>
    `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  const syncDotClass =
    syncState === "synced" ? "green" : syncState === "error" ? "red" : "";
  const syncLabel =
    syncState === "synced"
      ? "Synced across devices"
      : syncState === "syncing"
        ? "Syncing…"
        : syncState === "offline"
          ? "Offline — saved locally"
          : syncState === "error"
            ? "Sync error"
            : "Local mode";
  const syncSub =
    syncState === "synced"
      ? lastSyncedAt
        ? `Updated ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
        : `${seats.count || 1}/${seats.max} seats used`
      : syncState === "offline"
        ? "Changes sync when back online"
        : syncState === "syncing"
          ? "Saving to cloud…"
          : syncState === "error"
            ? "Check Settings / connection"
            : "Configure Firebase for cloud sync";

  function handleHeroPrepClick() {
    if (!isPrepStarted) {
      setShowStartPrepModal(true);
      return;
    }
    setFocusTodayToken((n) => n + 1);
    setTab("Timetable");
  }

  function confirmStartPreparation() {
    const startKey = getLocalDateKey();
    const startedTs = Date.now();
    if (preparationStartDate) {
      setShowStartPrepModal(false);
      return;
    }
    setData((d) => {
      const existingStart = d.preparationStartDate || inferPreparationStartDate(d.dailyLogs, startKey);
      if (existingStart) return d;
      const logs = normalizeDailyLogs(d.dailyLogs);
      const prev = logs[startKey] || {
        status: "",
        autoMarked: false,
        startedAt: 0,
        rating: 0,
        completedSlotIds: [],
        note: "",
        updatedAt: 0,
      };
      return {
        ...d,
        preparationStartDate: startKey,
        preparationStartedAt: startedTs,
        dailyLogs: {
          ...logs,
          [startKey]: {
            ...prev,
            status: prev.status || "present",
            autoMarked: false,
            startedAt: prev.startedAt || startedTs,
            updatedAt: startedTs,
          },
        },
      };
    });
    setShowStartPrepModal(false);
    setFocusTodayToken((n) => n + 1);
    setTab("Timetable");
    notify("Preparation started · Day 1 marked Present");
  }

  function toggleTodaySlot(slotId) {
    const currentToday = getLocalDateKey();
    const cutoffPassed = isPastAutoAbsentCutoff(new Date());
    setData((d) => {
      const logs = normalizeDailyLogs(d.dailyLogs);
      const prev = logs[currentToday] || {
        status: "",
        autoMarked: false,
        startedAt: 0,
        rating: 0,
        completedSlotIds: [],
        note: "",
        updatedAt: 0,
      };
      const exists = prev.completedSlotIds.includes(slotId);
      const nextIds = exists
        ? prev.completedSlotIds.filter((id) => id !== slotId)
        : [...prev.completedSlotIds, slotId];
      const shouldMarkPresent =
        Boolean(d.preparationStartDate) && !exists && !prev.status && !cutoffPassed;
      return {
        ...d,
        dailyLogs: {
          ...logs,
          [currentToday]: {
            ...prev,
            status: shouldMarkPresent ? "present" : prev.status,
            autoMarked: shouldMarkPresent ? false : prev.autoMarked,
            startedAt: shouldMarkPresent && !prev.startedAt ? Date.now() : prev.startedAt,
            completedSlotIds: nextIds,
            updatedAt: Date.now(),
          },
        },
      };
    });
  }

  const nav = [
    ["Dashboard", Home],
    ["Syllabus", BookOpen],
    ["Timetable", CalendarDays],
    ["PYQ Library", FileText],
    ["Exam Centre", ClipboardList],
    ["Results", BarChart3],
  ];

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <img src="/logo.png" alt="CDS Buddy logo" className="brand-logo" />
          </div>
          <div>
            <b>CDS Buddy</b>
            <small>IMA PREPARATION / 2027</small>
          </div>
        </div>
        <div className="nav-label">MAIN MENU</div>
        {nav.map(([n, I]) => (
          <button className={`nav-item ${tab === n ? "active" : ""}`} key={n} onClick={() => setTab(n)}>
            <I size={18} />
            {n}
          </button>
        ))}
        <div className="side-bottom">
          <div className="sync">
            <span className={`dot ${syncDotClass}`}></span>
            <div>
              <b>{syncLabel}</b>
              <small>{syncSub}</small>
            </div>
          </div>
          <button className={`nav-item ${tab === "Settings" ? "active" : ""}`} onClick={() => setTab("Settings")}>
            <Settings size={18} /> Settings
          </button>
          {user && (
            <button className="nav-item signout-btn" onClick={handleSignOut}>
              <LogOut size={18} /> Sign out
            </button>
          )}
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <div className="eyebrow">{user ? displayNameOverride || user.displayName || user.email : "PERSONAL TRAINING SYSTEM"}</div>
            <h1>{tab === "Exam" && activeTest ? "Live examination" : tab}</h1>
          </div>
          <div className="top-right">
            {activeTest && tab !== "Exam" && (
              <button className="exam-return" onClick={() => setTab("Exam")}>
                <Clock3 size={14} /> Return to exam · {fmtTime(timer)}
              </button>
            )}
            <span className="date-chip">
              <span className={`dot ${online ? "green" : ""}`}></span> CDS 1 · 2027
            </span>
            <div className="avatar" title={user ? user.email : "Local mode"}>
              {userInitials(user, displayNameOverride)}
            </div>
            <button
              className="icon-btn mobile-only"
              aria-label="Open Settings"
              title="Settings"
              onClick={() => setTab("Settings")}
            >
              <Settings size={18} />
            </button>
          </div>
        </header>

        {legacyOffer && (
          <div className="panel import-banner">
            <div>
              <b>Existing local data found on this browser</b>
              <p className="muted">
                Import your previous syllabus progress, papers, questions, and test history into{" "}
                <strong>{user?.email}</strong> so it syncs across all your devices?
              </p>
            </div>
            <div className="inline-actions">
              <button className="primary" onClick={handleImportLegacy}>
                Import data
              </button>
              <button className="secondary" onClick={() => setLegacyOffer(null)}>
                Dismiss
              </button>
            </div>
          </div>
        )}

        {tab === "Dashboard" && (
          <>
            <section className="hero">
              <div>
                <div className="eyebrow">MISSION STATUS / IMA ENTRY</div>
                <h2>
                  Your preparation.
                  <br />
                  <em>Under command.</em>
                </h2>
                <p>Track every topic, test your readiness and turn preparation into measurable progress.</p>
                <div className="hero-actions">
                  <button className="primary" onClick={handleHeroPrepClick}>
                    <Play size={16} /> {isPrepStarted ? "Today's check-in" : "Start preparation"}
                  </button>
                  <button className="secondary" onClick={() => setTab("Syllabus")}>
                    Continue syllabus <ChevronRight size={16} />
                  </button>
                </div>
                {(isPrepStarted || todayLog.status || attStats.streak > 0) && (
                  <div className="hero-status-row">
                    {isPrepStarted && (
                      <span className="pill att-lock-pill" title="Preparation cannot be cancelled once started">
                        <Lock size={11} /> Started {formatShortDate(preparationStartDate)} · Day {attStats.prepDayNumber}
                      </span>
                    )}
                    {todayLog.status && (
                      <span className={`att-pill ${todayLog.status}`}>
                        {todayLog.status === "present"
                          ? "Present today"
                          : todayLog.status === "partial"
                            ? "Partial today"
                            : todayLog.autoMarked
                              ? "Absent today (auto)"
                              : "Absent today"}
                      </span>
                    )}
                    {attStats.streak > 0 && (
                      <span className="pill">{attStats.streak}-day streak</span>
                    )}
                  </div>
                )}
              </div>
              <div className="ring-wrap">
                <div className="ring" style={{ "--pct": `${overall}%` }}>
                  <div>
                    <strong>{overall}%</strong>
                    <small>PREPARED</small>
                  </div>
                </div>
                <small className="muted">
                  {done} of {allTopics.length} topics completed
                </small>
              </div>
              <div className="hero-grid"></div>
            </section>
            <section className="stats">
              <Stat icon={BookOpen} label="TOPICS COMPLETED" value={`${done}/${allTopics.length}`} />
              <Stat icon={ClipboardList} label="TESTS ATTEMPTED" value={data.tests.length} />
              <Stat
                icon={Target}
                label="BEST SCORE"
                value={data.tests.length ? `${Math.max(...data.tests.map((t) => resultFor(t).marks)).toFixed(1)}/100` : "—"}
              />
              <Stat icon={Activity} label="OVERALL PROGRESS" value={`${overall}%`} />
            </section>
            <div className="section-head">
              <div>
                <div className="eyebrow">SUBJECT READINESS</div>
                <h3>Preparation breakdown</h3>
              </div>
              <button className="ghost" onClick={() => setTab("Syllabus")}>
                Open syllabus <ChevronRight size={15} />
              </button>
            </div>
            <section className="subject-grid">
              {subjectStats.map((s, i) => (
                <div className="subject-card" key={s.name}>
                  <div className="subject-top">
                    <span className="subject-icon">{i === 0 ? "Aa" : i === 1 ? "◎" : "∑"}</span>
                    <span className="muted">
                      {s.done}/{s.total} topics
                    </span>
                  </div>
                  <h3>{s.name}</h3>
                  <div className="progress-track">
                    <span style={{ width: `${s.pct}%` }} />
                  </div>
                  <div className="progress-foot">
                    <b>{s.pct}%</b>
                    <small>completed</small>
                  </div>
                </div>
              ))}
            </section>
            <div className="section-head">
              <div>
                <div className="eyebrow">RECENT ACTIVITY</div>
                <h3>Latest examinations</h3>
              </div>
              <button className="ghost" onClick={() => setTab("Results")}>
                All results <ChevronRight size={15} />
              </button>
            </div>
            <section className="panel">
              {data.tests.length ? (
                data.tests.slice(0, 4).map((t) => (
                  <div className="list-row" key={t.id}>
                    <div className="list-icon">
                      <ClipboardList size={17} />
                    </div>
                    <div className="grow">
                      <b>{t.subject} · PYQ attempt</b>
                      <small>{new Date(t.finishedAt || t.startedAt).toLocaleString()}</small>
                    </div>
                    <strong>{resultFor(t).marks.toFixed(2)}</strong>
                  </div>
                ))
              ) : (
                <Empty title="No examinations yet" body="Add PYQ questions and start your first timed test." />
              )}
            </section>
            {(() => {
              const today = getTodayName();
              const todaySlots = sortSlots(normalizeTimetable(data.timetable)[today]);
              const doneToday = todaySlots.filter((s) => todayLog.completedSlotIds.includes(s.id)).length;
              return (
                <>
                  <div className="section-head">
                    <div>
                      <div className="eyebrow">
                        TODAY&apos;S PLAN / {today.toUpperCase()}
                        {todaySlots.length > 0 ? ` · ${doneToday}/${todaySlots.length} DONE` : ""}
                      </div>
                      <h3>Today&apos;s schedule</h3>
                    </div>
                    <button
                      className="ghost"
                      onClick={() => {
                        setFocusTodayToken((n) => n + 1);
                        setTab("Timetable");
                      }}
                    >
                      Mark attendance <ChevronRight size={15} />
                    </button>
                  </div>
                  <section className="panel">
                    {todaySlots.length ? (
                      todaySlots.map((slot) => {
                        const checked = todayLog.completedSlotIds.includes(slot.id);
                        return (
                          <div className="list-row" key={slot.id}>
                            <input
                              type="checkbox"
                              className="dash-slot-check"
                              aria-label={`Mark ${slot.subject} slot done`}
                              checked={checked}
                              onChange={() => toggleTodaySlot(slot.id)}
                            />
                            <div className="grow">
                              <b style={checked ? { textDecoration: "line-through", opacity: 0.7 } : undefined}>
                                {slot.subject}
                                {slot.topic ? ` · ${slot.topic}` : ""}
                              </b>
                              <small>
                                {formatClock(slot.start)} – {formatClock(slot.end)}
                              </small>
                            </div>
                            {checked ? (
                              <CheckCircle2 size={17} className="success" />
                            ) : (
                              <strong>{formatMinutes(slotDurationMinutes(slot))}</strong>
                            )}
                          </div>
                        );
                      })
                    ) : (
                      <Empty
                        title={`No slots scheduled for ${today}`}
                        body="Open Timetable to plan your weekday subjects and log daily attendance."
                      />
                    )}
                  </section>
                </>
              );
            })()}
          </>
        )}

        {tab === "Timetable" && (
          <Timetable
            timetable={data.timetable}
            onChange={(nextTimetable) => setData((d) => ({ ...d, timetable: nextTimetable }))}
            dailyLogs={data.dailyLogs}
            onChangeLogs={(nextLogs) => setData((d) => ({ ...d, dailyLogs: nextLogs }))}
            preparationStartDate={preparationStartDate}
            onRequestStartPrep={() => setShowStartPrepModal(true)}
            todayKey={todayKey}
            isTodayCutoffPassed={isTodayCutoffPassed}
            focusTodayToken={focusTodayToken}
            notify={notify}
          />
        )}

        {tab === "Syllabus" && (
          <>
            <div className="page-intro">
              <div>
                <div className="eyebrow">TOPIC-BY-TOPIC CONTROL</div>
                <h2>Mission syllabus</h2>
                <p>Mark each topic complete when you have studied and revised it.</p>
              </div>
              <div className="big-percent">
                {overall}
                <small>% complete</small>
              </div>
            </div>
            <section className="subject-grid">
              {subjectStats.map((s) => (
                <div className="subject-card compact" key={s.name}>
                  <h3>{s.name}</h3>
                  <div className="progress-track">
                    <span style={{ width: `${s.pct}%` }} />
                  </div>
                  <small className="muted">
                    {s.done} of {s.total} topics · {s.pct}%
                  </small>
                </div>
              ))}
            </section>
            {syllabus.map((s) => (
              <section className="panel syllabus-panel" key={s.id}>
                <div className="syllabus-title">
                  <div>
                    <div className="eyebrow">{s.weight.toFixed(2)}% SUBJECT WEIGHT</div>
                    <h3>{s.name}</h3>
                  </div>
                  <span className="pill">{subjectStats.find((x) => x.name === s.name).pct}% done</span>
                </div>
                {s.topics.map(([group, items]) => {
                  const id = s.id + group;
                  const n = items.filter((item) => data.progress[`${s.id}:${group}:${item}`]).length;
                  return (
                    <div className="topic-group" key={group}>
                      <button className="group-head" onClick={() => setExpanded((e) => ({ ...e, [id]: !e[id] }))}>
                        {expanded[id] ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
                        <b>{group}</b>
                        <span className="muted">
                          {n}/{items.length}
                        </span>
                        <div className="mini-track">
                          <span style={{ width: `${(n / items.length) * 100}%` }} />
                        </div>
                      </button>
                      {expanded[id] && (
                        <div className="topic-list">
                          {items.map((item) => {
                            const tid = `${s.id}:${group}:${item}`;
                            return (
                              <label className="topic-check" key={tid}>
                                <input type="checkbox" checked={!!data.progress[tid]} onChange={() => toggleTopic(tid)} />
                                <span>{item}</span>
                                {data.progress[tid] && <CheckCircle2 size={16} className="success" />}
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            ))}
          </>
        )}

        {tab === "PYQ Library" && (
          <>
            <div className="page-intro">
              <div>
                <div className="eyebrow">SOURCE MATERIAL</div>
                <h2>PYQ library</h2>
                <p>Organise question papers and build an examinable question bank.</p>
              </div>
              <button className="primary" onClick={() => setShowAdd(true)}>
                <Plus size={16} /> Create paper
              </button>
            </div>
            <div className="upload-box">
              <Upload size={25} />
              <h3>Upload a question paper or answer key</h3>
              <p>Store PDFs and source files (up to 25 MB). Questions can also be entered manually below.</p>
              <label className="primary file-btn">
                Choose file
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.txt,.csv,.json,image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    uploadFile(f);
                  }}
                />
              </label>
              <small className="muted">
                {cloudEnabled && user
                  ? "Files are securely uploaded to your private Firebase Storage folder."
                  : "Local metadata is saved; sign in with Firebase configured for cloud file uploads."}
              </small>
            </div>
            <div className="section-head">
              <div>
                <div className="eyebrow">YOUR COLLECTION</div>
                <h3>Saved papers</h3>
              </div>
              <span className="pill">{data.papers.length} files / papers</span>
            </div>
            <section className="panel">
              {data.papers.length ? (
                data.papers.map((p) => (
                  <div className="list-row" key={p.id}>
                    <div className="list-icon">
                      <FileText size={17} />
                    </div>
                    <div className="grow">
                      <b>{p.title || p.name}</b>
                      <small>
                        {p.subject || "Uploaded file"} · {p.year || new Date(p.addedAt).getFullYear()}
                      </small>
                    </div>
                    {p.downloadUrl && (
                      <a
                        className="icon-btn"
                        href={p.downloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open file"
                        aria-label={`Open ${p.title || p.name}`}
                      >
                        <ExternalLink size={16} />
                      </a>
                    )}
                    <button
                      className="icon-btn"
                      aria-label={`Delete ${p.title || p.name}`}
                      title="Delete"
                      onClick={async () => {
                        if (!confirm(`Delete "${p.title || p.name}" from your library?`)) return;
                        if (p.storagePath) {
                          await deleteUploadedFile(p.storagePath).catch(() => {});
                        }
                        if (examSetup.paperId === p.id) {
                          setExamSetup((x) => ({ ...x, paperId: "" }));
                        }
                        setData((d) => ({
                          ...d,
                          papers: d.papers.filter((x) => x.id !== p.id),
                          questions: d.questions.map((q) => (q.paperId === p.id ? { ...q, paperId: null } : q)),
                        }));
                        notify("Paper removed");
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))
              ) : (
                <Empty title="Your library is empty" body="Create a paper or upload your first PYQ file." />
              )}
            </section>
            <section className="panel editor">
              <div className="eyebrow">QUESTION BANK</div>
              <h3>Add questions manually</h3>
              <p className="muted">Enter the question and four options. Assign the official answer from your key.</p>
              <div className="form-grid">
                <label>
                  Subject
                  <select
                    value={paper.subject}
                    onChange={(e) => {
                      const nextSubj = e.target.value;
                      setPaper((p) => ({ ...p, subject: nextSubj }));
                      const assigned = data.papers.find((p) => p.id === examSetup.paperId && p.title);
                      if (assigned && assigned.subject !== nextSubj) {
                        setExamSetup((x) => ({ ...x, paperId: "" }));
                      }
                    }}
                  >
                    {["English", "GK", "Mathematics"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Paper
                  <select
                    value={examSetup.paperId}
                    onChange={(e) => {
                      const pid = e.target.value;
                      const chosen = data.papers.find((p) => p.id === pid && p.title);
                      setExamSetup((x) => ({ ...x, paperId: pid }));
                      if (chosen) setPaper((p) => ({ ...p, subject: chosen.subject }));
                    }}
                  >
                    <option value="">Unassigned</option>
                    {data.papers
                      .filter((p) => p.title)
                      .map((p) => (
                        <option value={p.id} key={p.id}>
                          {p.title} ({p.subject})
                        </option>
                      ))}
                  </select>
                </label>
              </div>
              <label>
                Question
                <textarea
                  rows="3"
                  value={draft.text}
                  onChange={(e) => setDraft((d) => ({ ...d, text: e.target.value }))}
                  placeholder="Enter question text…"
                />
              </label>
              <div className="form-grid">
                {draft.options.map((v, i) => (
                  <label key={i}>
                    Option {["A", "B", "C", "D"][i]}
                    <input
                      value={v}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, options: d.options.map((x, j) => (j === i ? e.target.value : x)) }))
                      }
                      placeholder={`Enter option ${"ABCD"[i]}`}
                    />
                  </label>
                ))}
              </div>
              <div className="form-grid">
                <label>
                  Correct answer
                  <select value={draft.answer} onChange={(e) => setDraft((d) => ({ ...d, answer: e.target.value }))}>
                    {["A", "B", "C", "D"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Topic (optional)
                  <input
                    value={draft.topic}
                    onChange={(e) => setDraft((d) => ({ ...d, topic: e.target.value }))}
                    placeholder="e.g. Indian Polity"
                  />
                </label>
              </div>
              <button className="primary" onClick={addQuestion}>
                <Save size={16} /> Save question
              </button>
              <small className="muted">{data.questions.length} questions in question bank</small>
            </section>
            <section className="panel editor">
              <div className="eyebrow">OFFICIAL ANSWER KEY</div>
              <h3>Import answer key</h3>
              <p className="muted">
                Paste one mapping per line, such as <code>1,A</code>. For reliable grading, use question IDs or verify
                the imported mapping against your booklet series.
              </p>
              <textarea
                rows="5"
                value={keyText}
                onChange={(e) => setKeyText(e.target.value)}
                placeholder={"1,A\n2,C\n3,B"}
              />
              <button
                className="secondary"
                onClick={() => {
                  const k = parseAnswerKey(keyText);
                  if (!Object.keys(k).length) return notify("No valid rows found. Use question number,answer.");
                  setData((d) => {
                    const assigned = d.papers.find((p) => p.id === examSetup.paperId && p.title);
                    const target = d.questions.filter((q) =>
                      assigned ? q.paperId === assigned.id : q.subject === paper.subject
                    );
                    const updated = d.questions.map((q) => {
                      const index = target.findIndex((x) => x.id === q.id) + 1;
                      return index > 0 && k[index] ? { ...q, correctAnswer: k[index] } : q;
                    });
                    return { ...d, questions: updated, answerKey: { ...(d.answerKey || {}), ...k } };
                  });
                  notify(`${Object.keys(k).length} key entries imported and applied in question order`);
                }}
              >
                Import key
              </button>
            </section>
          </>
        )}

        {tab === "Exam Centre" && (
          <>
            <div className="page-intro">
              <div>
                <div className="eyebrow">SIMULATED UPSC EXAMINATION</div>
                <h2>Examination centre</h2>
                <p>Run timed subject-wise PYQ practice tests.</p>
              </div>
              <div className="exam-badge">
                <img src="/logo.png" alt="CDS Buddy logo" className="brand-logo badge-logo" /> IMA / 2027
              </div>
            </div>
            <section className="panel editor">
              <div className="eyebrow">CONFIGURE TEST</div>
              <h3>Examination setup</h3>
              <div className="form-grid">
                <label>
                  Subject
                  <select
                    value={examSetup.subject}
                    onChange={(e) => setExamSetup((x) => ({ ...x, subject: e.target.value, paperId: "" }))}
                  >
                    {["English", "GK", "Mathematics"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Question paper
                  <select
                    value={examSetup.paperId}
                    onChange={(e) => {
                      const pid = e.target.value;
                      const chosen = data.papers.find((p) => p.id === pid && p.title);
                      setExamSetup((x) => ({
                        ...x,
                        paperId: pid,
                        duration: chosen?.duration || x.duration,
                      }));
                    }}
                  >
                    <option value="">All subject questions</option>
                    {data.papers
                      .filter((p) => p.title && p.subject === examSetup.subject)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Duration (minutes)
                  <input
                    type="number"
                    min="1"
                    max="240"
                    value={examSetup.duration}
                    onChange={(e) => setExamSetup((x) => ({ ...x, duration: e.target.value }))}
                  />
                </label>
              </div>
              <div className="test-info">
                <div>
                  <b>
                    {
                      data.questions.filter(
                        (q) => q.subject === examSetup.subject && (!examSetup.paperId || q.paperId === examSetup.paperId)
                      ).length
                    }
                  </b>
                  <small>Available questions</small>
                </div>
                <div>
                  <b>{examSetup.subject === "Mathematics" ? "1 / −0.333" : "+0.833 / −0.278"}</b>
                  <small>Correct / incorrect marking</small>
                </div>
                <div>
                  <b>{examSetup.duration} min</b>
                  <small>Test duration</small>
                </div>
              </div>
              <button className="primary large" onClick={startTest}>
                <Play size={17} /> Start examination
              </button>
              <p className="notice">
                <AlertTriangle size={15} /> This version runs questions entered in the question bank. A PDF upload is
                stored as source material; it is not silently treated as parsed questions. Enter or import structured
                questions before starting a test.
              </p>
            </section>
            <section className="panel">
              <h3>Exam rules</h3>
              <ul className="rules">
                <li>Correct answer: +100/120 for English and GK; +1 for Mathematics.</li>
                <li>Incorrect answer: −100/360 for English and GK; −1/3 for Mathematics.</li>
                <li>Unanswered questions: 0 marks.</li>
                <li>Results are saved to your preparation history.</li>
              </ul>
            </section>
          </>
        )}

        {tab === "Exam" && activeTest && (
          <>
            <div className="exam-live">
              <div>
                <div className="eyebrow">LIVE TEST / {activeTest.subject.toUpperCase()}</div>
                <h2>Question paper</h2>
              </div>
              <div className={`timer ${timer < 300 ? "danger" : ""}`}>
                <Clock3 size={17} />
                {fmtTime(timer)}
              </div>
            </div>
            <div className="exam-layout">
              <section className="panel question-panel">
                {activeQuestions.map((q, i) => (
                  <div className="question" id={`question-${q.id}`} key={q.id}>
                    <div className="q-meta">
                      <span>
                        QUESTION {i + 1} / {activeQuestions.length}
                      </span>
                      <span>{q.topic || activeTest.subject}</span>
                    </div>
                    <h3>{q.text}</h3>
                    <div className="answers">
                      {q.options.map((o, j) => {
                        const letter = "ABCD"[j];
                        return (
                          <label
                            className={`answer ${activeTest.answers[q.id] === letter ? "selected" : ""}`}
                            key={letter}
                          >
                            <input
                              type="radio"
                              name={q.id}
                              checked={activeTest.answers[q.id] === letter}
                              onChange={() =>
                                setActiveTest((t) => ({ ...t, answers: { ...t.answers, [q.id]: letter } }))
                              }
                            />
                            <b>{letter}</b>
                            <span>{o}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
                <button
                  className="primary large"
                  onClick={() => {
                    if (confirm("Submit this examination?")) finishTest();
                  }}
                >
                  Submit examination
                </button>
              </section>
              <aside className="panel palette">
                <h3>Question palette</h3>
                <div className="palette-grid">
                  {activeQuestions.map((q, i) => (
                    <button
                      className={activeTest.answers[q.id] ? "answered" : ""}
                      aria-label={`Jump to question ${i + 1}`}
                      key={q.id}
                      onClick={() =>
                        document.getElementById(`question-${q.id}`)?.scrollIntoView({ behavior: "smooth" })
                      }
                    >
                      {i + 1}
                    </button>
                  ))}
                </div>
                <small className="muted">
                  {Object.keys(activeTest.answers).length} answered ·{" "}
                  {activeQuestions.length - Object.keys(activeTest.answers).length} remaining
                </small>
              </aside>
            </div>
          </>
        )}

        {tab === "Results" && (
          <>
            <div className="page-intro">
              <div>
                <div className="eyebrow">PERFORMANCE INTELLIGENCE</div>
                <h2>Test results</h2>
                <p>Review scores and track your progress over time.</p>
              </div>
            </div>
            <section className="stats">
              <Stat icon={ClipboardList} label="TOTAL ATTEMPTS" value={data.tests.length} />
              <Stat
                icon={Target}
                label="BEST SCORE"
                value={data.tests.length ? Math.max(...data.tests.map((t) => resultFor(t).marks)).toFixed(2) : "—"}
              />
              <Stat
                icon={Activity}
                label="AVERAGE SCORE"
                value={
                  data.tests.length
                    ? (data.tests.reduce((a, t) => a + resultFor(t).marks, 0) / data.tests.length).toFixed(2)
                    : "—"
                }
              />
            </section>
            <section className="panel">
              <h3>Score history</h3>
              {data.tests.length ? (
                <div className="chart">
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart
                      data={data.tests
                        .slice()
                        .reverse()
                        .map((t, i) => ({ attempt: `Test ${i + 1}`, score: resultFor(t).marks }))}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#26342e" />
                      <XAxis dataKey="attempt" stroke="#85948c" />
                      <YAxis stroke="#85948c" />
                      <Tooltip
                        contentStyle={{ background: "#101b16", border: "1px solid #304238", borderRadius: 8 }}
                        labelStyle={{ color: "#e8eee9", fontWeight: 700 }}
                        itemStyle={{ color: "#c6ed67" }}
                      />
                      <Bar dataKey="score" fill="#c6ed67" radius={[5, 5, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <Empty title="No score history" body="Complete an examination to see your performance chart." />
              )}
            </section>
            <section className="panel">
              <h3>Attempt history</h3>
              {data.tests.length ? (
                data.tests.map((t) => {
                  const r = resultFor(t);
                  return (
                    <div className="list-row" key={t.id}>
                      <div className="list-icon">
                        <BarChart3 size={17} />
                      </div>
                      <div className="grow">
                        <b>
                          {t.subject} · {new Date(t.finishedAt || t.startedAt).toLocaleDateString()}
                        </b>
                        <small>
                          {r.correct} correct · {r.wrong} incorrect · {r.unanswered} unanswered
                        </small>
                      </div>
                      <strong>{r.marks.toFixed(2)}</strong>
                    </div>
                  );
                })
              ) : (
                <Empty
                  title="No attempts recorded"
                  body="Complete an examination in Exam Centre to build your history."
                />
              )}
            </section>
          </>
        )}

        {tab === "Settings" && (
          <>
            <div className="page-intro">
              <div>
                <div className="eyebrow">SYSTEM CONFIGURATION</div>
                <h2>Settings</h2>
                <p>Manage your account, cross-device sync, and preparation workspace.</p>
              </div>
            </div>

            {user && (
              <section className="panel editor">
                <div className="eyebrow">ACCOUNT &amp; MULTI-DEVICE SYNC</div>
                <h3>{displayNameOverride || user.displayName || "Account"}</h3>
                <p className="muted">{user.email}</p>
                <div className="test-info">
                  <div>
                    <b>
                      <Users size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                      {seats.count || 1} / {seats.max}
                    </b>
                    <small>Active user seats</small>
                  </div>
                  <div>
                    <b>{syncLabel}</b>
                    <small>{lastSyncedAt ? new Date(lastSyncedAt).toLocaleString() : "Real-time sync active"}</small>
                  </div>
                </div>
                <div className="inline-actions">
                  <button className="secondary" onClick={handleSignOut}>
                    <LogOut size={16} /> Sign out
                  </button>
                  <button
                    className="danger-btn"
                    onClick={() => {
                      setDeleteError("");
                      setDeletePw("");
                      setShowDeleteAccount(true);
                    }}
                  >
                    <Trash2 size={16} /> Delete account &amp; free seat
                  </button>
                </div>
              </section>
            )}

            <section className="panel editor">
              <h3>Cloud storage</h3>
              <p className="muted">
                {cloudEnabled && user
                  ? "Real-time Firebase Firestore sync and offline caching are enabled for your account."
                  : "Firebase is not configured. Your workspace is currently saved in this browser's local storage."}
              </p>
              <div className="notice">
                <Cloud size={17} />{" "}
                {cloudEnabled && user
                  ? "Sign in with the same email on any phone, tablet, or desktop to access and sync your data in real time."
                  : "Enable Email/Password Auth, Firestore, and Storage in Firebase Console with firestore.rules and storage.rules from the repo."}
              </div>
              <h3>Backup and restore</h3>
              <p className="muted">Export your complete workspace as JSON. Keep a backup before changing devices.</p>
              <div className="inline-actions">
                <button
                  className="primary"
                  onClick={() => {
                    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
                    const a = document.createElement("a");
                    a.href = URL.createObjectURL(blob);
                    a.download = "cds-buddy-backup.json";
                    a.click();
                    URL.revokeObjectURL(a.href);
                  }}
                >
                  <Download size={16} /> Export backup
                </button>
                <label className="secondary file-btn">
                  Import backup
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      try {
                        const d = JSON.parse(await file.text());
                        if (!d || typeof d !== "object" || !d.progress || !Array.isArray(d.questions)) {
                          throw Error("Invalid backup format");
                        }
                        setData((current) => {
                          const next = normalizeState(d);
                          if (!current.preparationStartDate) return next;
                          const keepStart =
                            next.preparationStartDate &&
                            next.preparationStartDate < current.preparationStartDate
                              ? next.preparationStartDate
                              : current.preparationStartDate;
                          const keepStartedAt =
                            keepStart === current.preparationStartDate
                              ? current.preparationStartedAt
                              : next.preparationStartedAt;
                          return {
                            ...next,
                            preparationStartDate: keepStart,
                            preparationStartedAt: keepStartedAt,
                          };
                        });
                        notify("Backup restored");
                      } catch (err) {
                        notify(err.message);
                      }
                    }}
                  />
                </label>
              </div>
            </section>

            <section className="panel editor">
              <h3>Reset workspace</h3>
              <p className="muted">
                {isPrepStarted
                  ? "Clear syllabus progress, papers, questions, timetable, and results. Once started, your preparation start date and daily attendance cannot be cancelled."
                  : user
                    ? "Clear all progress, papers, questions, and results for your account (synced across devices)."
                    : "Permanently clear this browser's current preparation data."}
              </p>
              <button
                className="danger-btn"
                onClick={() => {
                  const msg = isPrepStarted
                    ? "Reset syllabus progress, papers, questions, timetable, and results? Your preparation start date and daily attendance cannot be cancelled and will be kept."
                    : "Delete all CDS Buddy workspace data?";
                  if (confirm(msg)) {
                    if (!user && !isPrepStarted) localStorage.removeItem("cds-command");
                    setData((current) => {
                      const activeStart =
                        current.preparationStartDate || inferPreparationStartDate(current.dailyLogs);
                      if (!activeStart) return initialState;
                      return {
                        ...initialState,
                        preparationStartDate: activeStart,
                        preparationStartedAt: current.preparationStartedAt,
                        dailyLogs: normalizeDailyLogs(current.dailyLogs),
                      };
                    });
                    notify(isPrepStarted ? "Workspace reset (preparation & attendance kept)" : "Workspace reset");
                  }
                }}
              >
                Reset all data
              </button>
            </section>
          </>
        )}
      </main>

      {showStartPrepModal && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowStartPrepModal(false);
          }}
        >
          <div
            className="panel editor modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="start-prep-title"
          >
            <div className="modal-head">
              <div>
                <div className="eyebrow">PERMANENT COMMITMENT</div>
                <h3 id="start-prep-title">Start your preparation?</h3>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close modal"
                onClick={() => setShowStartPrepModal(false)}
              >
                <X size={18} />
              </button>
            </div>
            <p className="notice">
              <AlertTriangle size={16} />
              <span>
                Once started, preparation <strong>cannot be cancelled</strong>. Day 1 starts today (
                <strong>{formatShortDate(todayKey)}</strong>) and is marked Present. Mark your attendance daily — any
                day left unmarked will be automatically marked <strong>Absent at 11:59 PM</strong>.
              </span>
            </p>
            <div className="modal-actions">
              <button type="button" className="secondary" onClick={() => setShowStartPrepModal(false)}>
                Not yet
              </button>
              <button type="button" className="primary" onClick={confirmStartPreparation}>
                <Play size={15} /> Start preparation
              </button>
            </div>
          </div>
        </div>
      )}

      {showAdd && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAdd(false);
          }}
        >
          <form className="panel editor modal" role="dialog" aria-modal="true" aria-labelledby="create-paper-title" onSubmit={createPaper}>
            <div className="modal-head">
              <div>
                <div className="eyebrow">NEW SOURCE PAPER</div>
                <h3 id="create-paper-title">Create question paper</h3>
              </div>
              <button type="button" className="icon-btn" aria-label="Close modal" onClick={() => setShowAdd(false)}>
                <X size={18} />
              </button>
            </div>
            <label>
              Paper title
              <input
                autoFocus
                required
                value={paper.title}
                onChange={(e) => setPaper((p) => ({ ...p, title: e.target.value }))}
                placeholder="e.g. CDS 1 2025 Set A"
              />
            </label>
            <div className="form-grid">
              <label>
                Subject
                <select value={paper.subject} onChange={(e) => setPaper((p) => ({ ...p, subject: e.target.value }))}>
                  {["English", "GK", "Mathematics"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label>
                Year
                <input
                  type="number"
                  min="2000"
                  max="2035"
                  value={paper.year}
                  onChange={(e) => setPaper((p) => ({ ...p, year: e.target.value }))}
                />
              </label>
            </div>
            <label>
              Duration (minutes)
              <input
                type="number"
                min="1"
                max="240"
                value={paper.duration}
                onChange={(e) => setPaper((p) => ({ ...p, duration: e.target.value }))}
              />
            </label>
            <div className="modal-actions">
              <button type="button" className="secondary" onClick={() => setShowAdd(false)}>
                Cancel
              </button>
              <button type="submit" className="primary">
                <Plus size={16} /> Create paper
              </button>
            </div>
          </form>
        </div>
      )}

      {showDeleteAccount && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowDeleteAccount(false);
          }}
        >
          <form
            className="panel editor modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-title"
            onSubmit={handleDeleteAccount}
          >
            <div className="modal-head">
              <div>
                <div className="eyebrow">PERMANENT ACTION</div>
                <h3 id="delete-account-title">Delete account &amp; free seat</h3>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close modal"
                onClick={() => setShowDeleteAccount(false)}
              >
                <X size={18} />
              </button>
            </div>
            <p className="muted">
              This permanently removes your account (<strong>{user?.email}</strong>) and all synced data, and frees 1
              of the {MAX_USERS} user seats.
            </p>
            {deleteError && (
              <div className="auth-alert error" role="alert">
                <AlertTriangle size={16} />
                <span>{deleteError}</span>
              </div>
            )}
            {isPasswordUser(user) ? (
              <label htmlFor="delete-pw">
                Confirm your password
                <input
                  id="delete-pw"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={deletePw}
                  onChange={(e) => setDeletePw(e.target.value)}
                  placeholder="Enter your password"
                />
              </label>
            ) : (
              <p className="notice">
                <AlertTriangle size={15} /> Clicking delete will open a Google confirmation popup to verify your account.
              </p>
            )}
            <div className="modal-actions">
              <button type="button" className="secondary" onClick={() => setShowDeleteAccount(false)}>
                Cancel
              </button>
              <button type="submit" className="danger-btn" disabled={deleteBusy}>
                {deleteBusy ? "Deleting…" : "Delete permanently"}
              </button>
            </div>
          </form>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function Stat({ icon: Icon, label, value }) {
  return (
    <div className="stat-card">
      <div className="stat-icon">
        <Icon size={18} />
      </div>
      <small>{label}</small>
      <strong>{value}</strong>
    </div>
  );
}

function Empty({ title, body }) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <FileText size={21} />
      </div>
      <b>{title}</b>
      <p>{body}</p>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
