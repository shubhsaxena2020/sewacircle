import {
  createContext,
  lazy,
  Suspense,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowRight,
  ChevronRight,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  UserRoundX,
} from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { Link } from "react-router";
import { ApiError, MOCK, api, defaultOptions } from "./api";
import { useUi } from "./ui-context";
import { formatNumber, formatPercent, formatSlot, type Key } from "./i18n";
import { briefState, MAX_BRIEF_CHARS } from "./logic";
import type {
  AttendanceRow,
  ContributionCard,
  Counterfactual,
  DropoutResult,
  EvalReport,
  ExtractionResult,
  LedgerEntry,
  LedgerVerification,
  RoleSpec,
  RosterBoth,
  RosterOptions,
  RosterResult,
  TaskSpec,
  Volunteer,
} from "./types";
import { RecruitRequests, VerdictPanel } from "./Verdict";
import { modelLabel } from "./modelLabel";
import { draftAiSource } from "./evidenceSource";
import { aiOfflineView, isAiOffline } from "./aiError";
import { SAMPLE_HOST_NOTES, sampleNotesAvailable } from "./sampleNotes";
import { isNetworkError, unreachableText } from "./netError";

const EvaluationChart = lazy(() => import("./EvaluationChart"));

type Step = "task" | "roles" | "crew" | "evidence" | "ledger" | "evaluation";
const steps: Step[] = [
  "task",
  "roles",
  "crew",
  "evidence",
  "ledger",
  "evaluation",
];
const methodKeys: { key: keyof RosterBoth; label: Key }[] = [
  { key: "cp_sat", label: "methodCp" },
  { key: "nearest_skill", label: "methodNear" },
  { key: "manual_greedy", label: "methodManual" },
  { key: "random_feasible", label: "methodRandom" },
];
const englishSample = [
  "Saturday morning water and hygiene camp for the village.",
  "We need a team lead, a local-language liaison, first-aid support,",
  "a logistics volunteer for supplies, a hygiene educator and a documentation volunteer.",
].join(" ");
const hinglishSample = [
  "Saturday subah gaon mein water aur hygiene camp hai.",
  "Team lead, local language se baat karne wala, first-aid support,",
  "supplies ke liye logistics, hygiene educator aur documentation volunteer chahiye.",
].join(" ");
const safetySkills = new Set([
  "first_aid",
  "disaster_response",
  "driving_transport",
]);
const blankRole = (): RoleSpec => ({
  id: "manual-" + crypto.randomUUID().slice(0, 8),
  role: "",
  count: 1,
  required_skills: [],
  min_level: 1,
  priority: "must",
  needs_experienced: false,
  evidence_span: "",
  confidence: "high",
  unresolved: false,
});
function errorText(err: unknown) {
  return isNetworkError(err) ? unreachableText() : err instanceof Error ? err.message : String(err);
}

function useConsoleModel() {
  const { t, lang, role } = useUi();
  const reducedMotion = useReducedMotion();
  const initial = new URLSearchParams(location.search).get(
    "step",
  ) as Step | null;
  const [step, setStep] = useState<Step>(
    initial && steps.includes(initial) ? initial : "task",
  );
  const [tasks, setTasks] = useState<TaskSpec[]>([]);
  const [volunteers, setVolunteers] = useState<Volunteer[]>([]);
  const [taskId, setTaskId] = useState("");
  const [brief, setBrief] = useState("");
  const [extraction, setExtraction] = useState<ExtractionResult | null>(null);
  const [roles, setRoles] = useState<RoleSpec[]>([]);
  const [options, setOptions] = useState<RosterOptions>(defaultOptions);
  const [all, setAll] = useState<RosterBoth | null>(null);
  const [roster, setRoster] = useState<RosterResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [errState, setErrState] = useState({ text: "", technical: "", title: "" });
  const error = errState.text;
  const setError = (text: string, technical = "", title = "") => setErrState({ text, technical, title });
  const [notes, setNotes] = useState("");
  const [hours, setHours] = useState<Record<string, number>>({});
  const [cards, setCards] = useState<ContributionCard[]>([]);
  const [preview, setPreview] = useState<ContributionCard[]>([]);   // phase 1 of the draft: rules read of the notes, shown while the model drafts
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [verification, setVerification] = useState<LedgerVerification | null>(
    null,
  );
  const [report, setReport] = useState<EvalReport | null>(null);
  const [dropout, setDropout] = useState<DropoutResult | null>(null);
  const [whyId, setWhyId] = useState("");
  const [counter, setCounter] = useState<Counterfactual | null>(null);
  const [copied, setCopied] = useState(false);
  const [fix, setFix] = useState<Record<string, number>>({});
  const [revisionReason, setRevisionReason] = useState<Record<string, string>>(
    {},
  );
  const [canRevise, setCanRevise] = useState(false);
  const planVersion = useRef(0);
  const taskIdRef = useRef(taskId);
  useEffect(() => { taskIdRef.current = taskId; }, [taskId]);

  useEffect(() => {
    let active = true;
    api.tasksLang(lang)
      .then((data) => {
        if (!active) return;
        setTasks(data);
        const selected = data.find((item) => item.id === taskIdRef.current) ?? data[0];
        if (selected) {
          if (!taskIdRef.current) setTaskId(selected.id);
          setBrief(selected.brief_text);
        }
      })
      .catch((e) => { if (active) setError(errorText(e)); });
    return () => { active = false; };
  }, [lang]);
  useEffect(() => {
    let active = true;
    api.volunteers()
      .then((data) => { if (active) setVolunteers(data); })
      .catch((e) => { if (active) setError(errorText(e)); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    api.capabilities(role)
      .then((data) => setCanRevise(data.actions.includes("request_revision")))
      .catch(() => setCanRevise(false));
  }, [role]);
  useEffect(() => {
    planVersion.current += 1;
    const reset = window.setTimeout(() => {
      setAll(null);
      setRoster(null);
      setCards([]);
      setDropout(null);
      setCounter(null);
      setVerification(null);
      setStep(current => ['crew', 'evidence', 'ledger'].includes(current) ? 'roles' : current);
    }, 0);
    return () => window.clearTimeout(reset);
  }, [taskId, brief, roles, options]);
  useEffect(() => {
    let active = true;
    api
      .cards()
      .then((data) => {
        if (active) setCards(data.filter((card) => card.task_id === taskId));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [taskId]);
  useEffect(() => {
    if (step === "ledger") refreshLedger();
    if (step === "evaluation" && !report) loadEval();
  }, [step, report]);
  const site = tasks.find((x) => x.id === taskId);
  const task = useMemo(
    () => (site ? { ...site, brief_text: brief, roles } : null),
    [site, brief, roles],
  );
  const candidates = volunteers.filter(
    (v) => !roster?.assignments.some((a) => a.volunteer_id === v.id),
  );
  function chooseTask(id: string) {
    const next = tasks.find((x) => x.id === id);
    setTaskId(id);
    setBrief(next?.brief_text ?? "");
    setExtraction(null);
    setRoles([]);
    setAll(null);
    setRoster(null);
    setCards([]);
    setNotes("");
    setHours({});
    setDropout(null);
  }
  async function extract() {
    if (briefState(brief) !== "ok") return;
    setBusy(true);
    setError("");
    try {
      const result = await api.extract(brief);
      setExtraction(result);
      setRoles(
        result.roles.map((r, i) => ({
          id: `role-${String(i + 1).padStart(2, "0")}`,
          role: r.role,
          count: r.count,
          required_skills: r.required_skills,
          min_level: 1,
          priority: "must",
          needs_experienced: false,
          evidence_span: r.evidence_span,
          confidence: r.confidence,
          unresolved: !!r.unresolved,
          safety_critical: r.required_skills.some((s) => safetySkills.has(s)),
        })),
      );
      setStep("roles");
    } catch (e) {
      if (isAiOffline(e)) {
        const v = aiOfflineView(e, lang);   // a friendly line; the raw text goes in a closed "Technical details"
        setError(v.text, v.technical, v.title);
      } else setError(errorText(e));
      // No AI answer: never show the drive's preset roles as if the AI had drafted them (red-team 77, bug 1).
      // Clear any earlier extraction and give one blank row for manual entry.
      setExtraction(null);
      setRoles([blankRole()]);
      setStep("roles");
    } finally {
      setBusy(false);
    }
  }
  async function build() {
    if (!task) return;
    setBusy(true);
    setError("");
    setDropout(null);
    setCounter(null);
    const version = planVersion.current;
    try {
      const data = await api.roster(task, options, lang);
      if (version !== planVersion.current) return;
      setAll(data);
      setRoster(data.cp_sat);
      setStep("crew");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function doDrop(id: string) {
    if (!task || !roster) return;
    setBusy(true);
    setError("");
    const version = planVersion.current;
    try {
      const result = await api.dropout(task, roster, id, options);
      if (version !== planVersion.current) return;
      setDropout(result);
      setRoster(result.roster_after);
      setCounter(null);
      setCards([]);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function askWhy() {
    if (!task || !roster || !whyId) return;
    setBusy(true);
    setError("");
    try {
      setCounter(await api.whyNot(task, roster, whyId, options));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function draft() {
    if (!task || !roster) return;
    const rows: AttendanceRow[] = roster.assignments
      .filter((a) => hours[a.volunteer_id] !== undefined)
      .map((a) => ({
        volunteer_id: a.volunteer_id,
        task_id: task.id,
        hours: hours[a.volunteer_id],
      }));
    setBusy(true);
    setError("");
    const version = planVersion.current;
    let drafting = true;
    setPreview([]);
    if (!cards.some((c) => c.task_id === task.id)) {   // a first draft only: a re-draft already has real cards on screen
      api.draftPreview(task, notes, rows, roster.assignments)
        .then((p) => { if (drafting && version === planVersion.current) setPreview(p); })
        .catch(() => { /* the preview is a convenience; the real draft decides success */ });
    }
    try {
      const result = await api.draft(task, notes, rows, roster.assignments);
      if (version === planVersion.current) setCards(result);
    } catch (e) {
      if (isAiOffline(e)) { const v = aiOfflineView(e, lang); setError(v.text, v.technical, v.title); } else setError(errorText(e));
    } finally {
      drafting = false;
      setPreview([]);
      setBusy(false);
    }
  }
  async function decide(
    card: ContributionCard,
    action: "confirm" | "correct" | "reject" | "request_revision",
  ) {
    setBusy(true);
    setError("");
    try {
      const updated = await api.decide(
        card.id,
        action,
        action === "correct"
          ? (fix[card.id] ?? card.recorded_hours ?? card.claimed_hours)
          : undefined,
        action === "request_revision"
          ? revisionReason[card.id]?.trim()
          : undefined,
      );
      setCards((cs) => cs.map((c) => (c.id === card.id ? updated : c)));
      await refreshLedger();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setCards((await api.cards()).filter((c) => c.task_id === taskId));
        await refreshLedger();
      }
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function refreshLedger() {
    try {
      setLedger(await api.ledger());
    } catch (e) {
      setError(errorText(e));
    }
  }
  async function verify() {
    try {
      setVerification(await api.verify());
      await refreshLedger();
    } catch (e) {
      setError(errorText(e));
    }
  }
  async function exportCard(card: ContributionCard) {
    try {
      const credential = await api.credential(card.id);
      const blob = new Blob([JSON.stringify(credential, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${card.id}-unsigned.json`;
      anchor.click();
      URL.revokeObjectURL(url);
      await refreshLedger();
    } catch (e) {
      setError(errorText(e));
    }
  }
  async function loadEval() {
    setBusy(true);
    setError("");
    try {
      setReport(await api.evalReport());
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  function goEvidence() {
    setStep("evidence");
  }
  function updateRole(index: number, patch: Partial<RoleSpec>) {
    setRoles((rs) => rs.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }
  const canGo = (s: Step) =>
    s === "task" ||
    s === "evaluation" ||
    (s === "roles" && roles.length > 0) ||
    (["crew", "evidence", "ledger"].includes(s) && !!roster);
  return {
    t,
    lang,
    reducedMotion,
    step,
    setStep,
    tasks,
    volunteers,
    taskId,
    brief,
    setBrief,
    extraction,
    setExtraction,
    roles,
    setRoles,
    options,
    setOptions,
    all,
    roster,
    busy,
    error,
    errorTechnical: errState.technical,
    errorTitle: errState.title,
    setError,
    notes,
    setNotes,
    hours,
    setHours,
    cards,
    ledger,
    verification,
    report,
    dropout,
    revisionReason,
    setRevisionReason,
    canRevise,
    whyId,
    setWhyId,
    counter,
    copied,
    setCopied,
    fix,
    setFix,
    site,
    task,
    candidates,
    chooseTask,
    extract,
    build,
    doDrop,
    askWhy,
    draft,
    preview,
    decide,
    refreshLedger,
    verify,
    exportCard,
    loadEval,
    goEvidence,
    updateRole,
    canGo,
  };
}

type ConsoleModel = ReturnType<typeof useConsoleModel>;
const ConsoleContext = createContext<ConsoleModel | null>(null);
function useConsoleView() {
  const view = useContext(ConsoleContext);
  if (!view) throw new Error("Console view is outside its provider");
  return view;
}

export default function Console() {
  const view = useConsoleModel();
  const {
    t,
    reducedMotion,
    step,
    setStep,
    roster,
    all,
    options,
    setOptions,
    busy,
    dropout,
    doDrop,
    candidates,
    whyId,
    setWhyId,
    askWhy,
    counter,
    copied,
    setCopied,
    goEvidence,
    task,
    error,
    errorTechnical,
    errorTitle,
    setError,
    canGo,
    build,
  } = view;
  return (
    <ConsoleContext.Provider value={view}>
      <div className="console-page page-shell">
        <div className="page-intro">
          <span className="kicker">{t("heroEyebrow")}</span>
          <h1>{t("consoleTitle")}</h1>
          <p>{t("consoleSub")}</p>
        </div>
        <div className="console-layout">
          <aside className="console-sidebar">
            <nav aria-label={t("console")}>
              {steps.map((s, i) => (
                <button
                  key={s}
                  disabled={!canGo(s)}
                  className={
                    "console-nav-item " + (step === s ? "selected" : "")
                  }
                  onClick={() => setStep(s)}
                >
                  <span className="nav-index">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  {t(s)}
                  <ChevronRight size={15} />
                </button>
              ))}
            </nav>
            <div className="sidebar-note">
              <ShieldCheck size={22} />
              <p>{t("checkedRule")}</p>
            </div>
          </aside>
          <div className="console-content">
            <AnimatePresence mode="wait">
              <motion.div
                key={step}
                initial={reducedMotion ? false : { y: 8 }}
                animate={{ y: 0 }}
                exit={reducedMotion ? undefined : { y: -6 }}
                transition={{ duration: reducedMotion ? 0 : 0.2 }}
              >
                {step === "task" && <TaskStep />}
                {step === "roles" && <RolesStep />}
                {step === "crew" && roster && (
                  <CrewView
                    task={task!}
                    roster={roster}
                    all={all}
                    options={options}
                    setOptions={setOptions}
                    build={build}
                    busy={busy}
                    dropout={dropout}
                    doDrop={doDrop}
                    candidates={candidates}
                    whyId={whyId}
                    setWhyId={setWhyId}
                    askWhy={askWhy}
                    counter={counter}
                    copied={copied}
                    setCopied={setCopied}
                    next={goEvidence}
                  />
                )}
                {step === "evidence" && <EvidenceStep />}
                {step === "ledger" && <LedgerStep />}
                {step === "evaluation" && <EvaluationStep />}
              </motion.div>
            </AnimatePresence>
            {error && (
              <div className="error-box" role="alert">
                <strong>{errorTitle || t("error")}</strong>
                <p>{error}</p>
                {errorTechnical && (
                  <details data-testid="error-technical">
                    <summary>{t("techDetails")}</summary>
                    <p className="mono">{errorTechnical}</p>
                  </details>
                )}
                <button className="small-icon" onClick={() => setError("")}>
                  {t("close")}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </ConsoleContext.Provider>
  );
}

function TaskStep() {
  const {
    t,
    lang,
    tasks,
    taskId,
    chooseTask,
    site,
    brief,
    setBrief,
    busy,
    extract,
    setExtraction,
    setRoles,
    setStep,
  } = useConsoleView();
  const ui = useUi();
  return (
    <section className="work-panel">
      <div className="panel-title">
        <span className="kicker">{t("task")}</span>
        <h2>{t("chooseDrive")}</h2>
      </div>
      <label className="field">
        <span>{t("chooseDrive")}</span>
        <select value={taskId} onChange={(e) => chooseTask(e.target.value)} disabled={!tasks.length}>
          {!tasks.length && <option value="">{t("noDrives")}</option>}
          {tasks.map((x) => (
            <option key={x.id} value={x.id}>
              {x.title} · {x.block}, {x.district}
            </option>
          ))}
        </select>
      </label>
      <div className="task-meta">
        {site && (
          <>
            <span>
              {site.district} / {site.block}
            </span>
            <span>{formatSlot(site.slot, lang)}</span>
            <span>
              {formatNumber(site.max_travel_km, lang)} {t("km")}
            </span>
          </>
        )}
      </div>
      {taskId && ui.actions?.includes("read_impact_report") && (
        <Link className="button outline" to={`/impact/${taskId}`} data-testid="impact-link">{ui.t("impactLink")}</Link>
      )}
      <label className="field">
        <span>{t("brief")}</span>
        <textarea
          rows={7}
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
        />
        <small>{t("briefHelp")}</small>
        <small data-testid="brief-counter" className={briefState(brief) === "too_long" ? "brief-over" : undefined} role={briefState(brief) === "too_long" ? "alert" : undefined}>
          {formatNumber(brief.length, lang)} / {formatNumber(MAX_BRIEF_CHARS, lang)}
          {briefState(brief) === "too_long" && ` · ${t("briefTooLong")}`}
        </small>
      </label>
      <div className="sample-row">
        <button disabled={!site?.brief_text} onClick={() => setBrief(site?.brief_text ?? "")}>
          {t("sampleHi")}
        </button>
        <button onClick={() => setBrief(englishSample)}>{t("sampleEn")}</button>
        <button onClick={() => setBrief(hinglishSample)}>
          {t("sampleHinglish")}
        </button>
      </div>
      <div className="panel-actions">
        <button
          className="button primary"
          onClick={extract}
          disabled={busy || briefState(brief) !== "ok"}
        >
          {busy ? t("extracting") : t("extract")}
          <ArrowRight size={17} />
        </button>
        <button
          className="text-button"
          onClick={() => {
            setExtraction(null);   // manual roles carry no AI draft label, source phrase or confidence
            setRoles(site?.roles ?? [blankRole()]);
            setStep("roles");
          }}
        >
          {t("manualRoles")}
        </button>
      </div>
    </section>
  );
}

function RolesStep() {
  const { t, lang, extraction, roles, setRoles, updateRole, build, busy } =
    useConsoleView();
  return (
    <section className="work-panel">
      <div className="panel-title">
        <span className="kicker">{t("roles")}</span>
        <h2 data-testid="roles-title">{t(extraction ? "rolesTitle" : "rolesManualTitle")}</h2>
        <p>{t(extraction ? "rolesSub" : "rolesManualSub")}</p>
      </div>
      {extraction && (
        <div className="info-strip">
          <span className="tag draft-tag">{t("draft")}</span>
          <span data-testid="extract-model" title={extraction.model} data-ai-source={extraction.ai_source ?? (extraction.cached ? "saved" : "live")}>
            {modelLabel(extraction.model)} {extraction.cached && `· ${t(extraction.reused_this_run ? "cachedNow" : "cached")}`}
          </span>
          {extraction.redactions > 0 && (
            <span>
              {formatNumber(extraction.redactions, lang)} {t("redactions")}
            </span>
          )}
        </div>
      )}
      {extraction?.needs_decision.length ? (
        <div className="decision-box">
          <strong>{t("needsDecision")}</strong>
          <ul>
            {extraction.needs_decision.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="role-list">
        {roles.map((r, i) => (
          <article
            key={r.id}
            className={"role-editor " + (r.unresolved ? "unresolved" : "")}
          >
            <div className="role-editor-head">
              <span className="role-number">
                {String(i + 1).padStart(2, "0")}
              </span>
              {/* "AI draft" only on rows the extraction produced: a row typed by hand (id "manual-...", also every row after
                  a failed extraction) is not an AI draft (red-team 77 bug 1, e2e-friendly-offline) */}
              {(r.unresolved || (extraction && !r.id.startsWith("manual-"))) && (
                <span
                  className={"tag " + (r.unresolved ? "warn-tag" : "draft-tag")}
                >
                  {r.unresolved ? t("unresolved") : t("draft")}
                </span>
              )}
              <button
                aria-label={t("removeRole")}
                title={t("removeRole")}
                className="small-icon"
                onClick={() => setRoles(roles.filter((_, j) => j !== i))}
              >
                ×
              </button>
            </div>
            <div className="role-fields">
              <label className="field">
                <span>{t("roles")}</span>
                <input
                  value={r.role}
                  onChange={(e) => updateRole(i, { role: e.target.value })}
                />
              </label>
              <label className="field small-field">
                <span>{t("count")}</span>
                <input
                  type="number"
                  min="1"
                  max="20"
                  value={r.count}
                  onChange={(e) =>
                    updateRole(i, {
                      count: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                />
              </label>
              <label className="field">
                <span>{t("requiredSkills")}</span>
                <input
                  value={r.required_skills.join(", ")}
                  onChange={(e) =>
                    updateRole(i, {
                      required_skills: e.target.value
                        .split(",")
                        .map((x) => x.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </label>
              <label className="field small-field">
                <span>{t("priority")}</span>
                <select
                  value={r.priority}
                  onChange={(e) =>
                    updateRole(i, {
                      priority: e.target.value as "must" | "should",
                    })
                  }
                >
                  <option value="must">{t("must")}</option>
                  <option value="should">{t("should")}</option>
                </select>
              </label>
            </div>
            {extraction && (   /* source phrase and confidence exist only for AI-drafted roles */
              <div className="role-source">
                <span>{t("sourcePhrase")}</span>
                <q>{r.evidence_span || "—"}</q>
                <span className="confidence">
                  {t("confidence")}:{" "}
                  {t(
                    r.confidence === "high"
                      ? "confidenceHigh"
                      : r.confidence === "medium"
                        ? "confidenceMedium"
                        : "confidenceLow",
                  )}
                </span>
              </div>
            )}
            <label className="check-row">
              <input
                type="checkbox"
                checked={!!r.unresolved}
                onChange={(e) =>
                  updateRole(i, { unresolved: e.target.checked })
                }
              />
              {t("unresolved")}
            </label>
          </article>
        ))}
      </div>
      <div className="panel-actions">
        <button
          className="button outline"
          onClick={() => setRoles([...roles, blankRole()])}
        >
          {t("addRole")}
        </button>
        <button
          className="button primary"
          onClick={build}
          disabled={
            busy || roles.length === 0 || roles.some((r) => !r.role.trim())
          }
        >
          {busy ? t("building") : t("buildCrew")}
          <ArrowRight size={17} />
        </button>
      </div>
    </section>
  );
}

function EvidenceStep() {
  const {
    t,
    lang,
    roster,
    notes,
    setNotes,
    hours,
    setHours,
    busy,
    draft,
    preview,
    cards,
    task,
    volunteers,
    decide,
    fix,
    setFix,
    exportCard,
    setStep,
    revisionReason,
    setRevisionReason,
    canRevise,
  } = useConsoleView();
  return (
    roster && (
      <section className="work-panel">
        <div className="panel-title">
          <span className="kicker">{t("evidence")}</span>
          <h2>{t("hostNotes")}</h2>
          <p>{t("principleThree")}</p>
        </div>
        <label className="field">
          <span>{t("hostNotes")}</span>
          <textarea
            rows={6}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <small>{t("notesHelp")}</small>
        </label>
        <div className="sample-row">
          <button
            disabled={!sampleNotesAvailable(roster.assignments.map((a) => a.volunteer_name))}
            onClick={() => setNotes(SAMPLE_HOST_NOTES)}
          >
            {t("sampleNotes")}
          </button>
        </div>
        <div className="attendance-head">
          <h3>{t("attendance")}</h3>
          <span>{t("synthetic")}</span>
        </div>
        <div className="attendance-list">
          {roster.assignments.map((a) => (
            <label key={a.volunteer_id} className="attendance-row">
              <span>{a.volunteer_name}</span>
              <span>{t("hours")}</span>
              <input
                aria-label={`${a.volunteer_name} ${t("hours")}`}
                type="number"
                min="0"
                max="24"
                step=".5"
                value={hours[a.volunteer_id] ?? ""}
                onChange={(e) =>
                  setHours((current) => {
                    const next = { ...current };
                    if (e.target.value === "") delete next[a.volunteer_id];
                    else next[a.volunteer_id] = Number(e.target.value);
                    return next;
                  })
                }
              />
            </label>
          ))}
        </div>
        <button
          className="button primary"
          disabled={busy || !notes.trim()}
          onClick={draft}
        >
          {busy ? t("drafting") : t("draftCards")}
          <Sparkles size={17} />
        </button>
        {busy && preview.length > 0 && (
          <div className="draft-preview" data-testid="draft-preview" role="status">
            <p className="small-caveat" data-testid="draft-preview-note">{t("draftPreviewNote")}</p>
            <div className="cards-grid">
              {preview.map((card) => (
                <article key={card.id} className="preview-card" data-testid="preview-card">
                  <div className="card-top"><span className="tag">{t("draftPreviewTag")}</span></div>
                  <h3>{volunteers.find((v) => v.id === card.volunteer_id)?.display_name ?? card.volunteer_id}</h3>
                  <p>{card.role}</p>
                  <p>{card.summary}</p>
                  <div className="card-hours">
                    <span>{t("claimed")} <b>{formatNumber(card.claimed_hours, lang, 1)}</b></span>
                    <span>{t("recorded")} <b>{card.recorded_hours == null ? "—" : formatNumber(card.recorded_hours, lang, 1)}</b></span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}
        {!busy && cards.some((c) => c.task_id === task?.id) && cards.filter((c) => c.task_id === task?.id).every((c) => c.drafted_by === "human") && (
          <p className="small-caveat" data-testid="draft-offline-note" role="status">{t("aiOfflineRules")}</p>
        )}
        {!busy && (() => {
          const src = draftAiSource(cards.filter((c) => c.task_id === task?.id));
          return src ? <p className="small-caveat" data-testid="draft-ai-source" data-ai-source={src} role="status">{t(src === "saved" ? "cardsAiSaved" : "cardsAiLive")}</p> : null;
        })()}
        <div className="cards-grid">
          {cards
            .filter((c) => c.task_id === task?.id)
            .map((card) => (
              <article key={card.id} className="contribution-card">
                <div className="card-top">
                  <span className="tag">{t("card")}</span>
                  <span
                    className={
                      "tag " +
                      (card.status === "flagged"
                        ? "warn-tag"
                        : card.status === "confirmed" ||
                            card.status === "corrected"
                          ? "ready-tag"
                          : "draft-tag")
                    }
                  >
                    {t(
                      card.status === "flagged"
                        ? "statusFlagged"
                        : card.status === "confirmed"
                          ? "statusConfirmed"
                          : card.status === "corrected"
                            ? "statusCorrected"
                        : card.status === "rejected"
                              ? "statusRejected"
                              : card.status === "revision_requested"
                                ? "statusRevisionRequested"
                              : "statusDraft",
                    )}
                  </span>
                </div>
                <h3>
                  {volunteers.find((v) => v.id === card.volunteer_id)
                    ?.display_name ?? card.volunteer_id}
                </h3>
                <p>{card.role}</p>
                <p>{card.summary}</p>
                {canRevise && card.status === "revision_requested" && card.revision_reason && (
                  <p className="revision-reason">{t("revisionReason")}: {card.revision_reason}</p>
                )}
                {canRevise && card.status === "revision_requested" && (
                  <button className="button outline" onClick={draft} disabled={busy || !notes.trim()}>
                    {t("redraftCards")}
                  </button>
                )}
                <div className="card-hours">
                  <span>
                    {t("claimed")}{" "}
                    <b>{formatNumber(card.claimed_hours, lang, 1)}</b>
                  </span>
                  <span>
                    {t("recorded")}{" "}
                    <b>
                      {card.recorded_hours == null
                        ? "—"
                        : formatNumber(card.recorded_hours, lang, 1)}
                    </b>
                  </span>
                </div>
                {card.flags.length > 0 && (
                  <div className="flag-list">
                    <strong>{t("flags")}</strong>
                    {card.flags.map((f, i) => (
                      <p key={i}>{f.message}</p>
                    ))}
                  </div>
                )}
                {["draft", "flagged"].includes(card.status) && (
                  <div className="card-actions">
                    <button
                      onClick={() => decide(card, "confirm")}
                      disabled={busy}
                    >
                      {t("confirm")}
                    </button>
                    <label>
                      <span>{t("correct")}</span>
                      <input
                        aria-label={`${t("correct")} ${card.id}`}
                        type="number"
                        min="0"
                        max="24"
                        step=".5"
                        value={
                          fix[card.id] ??
                          card.recorded_hours ??
                          card.claimed_hours
                        }
                        onChange={(e) =>
                          setFix({ ...fix, [card.id]: Number(e.target.value) })
                        }
                      />
                    </label>
                    <button
                      onClick={() => decide(card, "correct")}
                      disabled={busy}
                    >
                      {t("correct")}
                    </button>
                    <button
                      onClick={() => decide(card, "reject")}
                      disabled={busy}
                    >
                      {t("reject")}
                    </button>
                    {canRevise && (
                      <label>
                        <span>{t("revisionReason")}</span>
                        <input
                          aria-label={`${t("revisionReason")} ${card.id}`}
                          value={revisionReason[card.id] ?? ""}
                          onChange={e => setRevisionReason({ ...revisionReason, [card.id]: e.target.value })}
                        />
                        <button
                          onClick={() => decide(card, "request_revision")}
                          disabled={busy || !revisionReason[card.id]?.trim()}
                        >{t("requestRevision")}</button>
                      </label>
                    )}
                  </div>
                )}
                {["confirmed", "corrected"].includes(card.status) && (
                  <button
                    className="text-button"
                    onClick={() => exportCard(card)}
                  >
                    {t("export")}
                  </button>
                )}
              </article>
            ))}
        </div>
        {cards.length > 0 && (
          <button className="button outline" onClick={() => setStep("ledger")}>
            {t("ledger")}
            <ArrowRight size={17} />
          </button>
        )}
      </section>
    )
  );
}

function LedgerStep() {
  const { t, lang, verification, verify, ledger } = useConsoleView();
  return (
    <section className="work-panel">
      <div className="panel-title">
        <span className="kicker">{t("ledger")}</span>
        <h2>{t("ledgerTitle")}</h2>
        <p>{t("ledgerNote")}</p>
      </div>
      <div className="ledger-toolbar">
        <button className="button primary" onClick={verify}>
          {t("verify")}
          <ShieldCheck size={17} />
        </button>
        {verification && (
          <strong
            role="status"
            className={verification.ok ? "success-text" : "error-text"}
          >
            {verification.ok ? t("verified") : t("failed")} ·{" "}
            {formatNumber(verification.entries, lang)}
          </strong>
        )}
      </div>
      {ledger.length === 0 ? (
        <p className="empty-state">{t("emptyLedger")}</p>
      ) : (
        <div className="ledger-chain">
          {ledger.map((entry, i) => (
            <article className="ledger-block" key={i}>
              <span className="ledger-index">
                {formatNumber(entry.index, lang)}
              </span>
              <div>
                <strong>{entry.action}</strong>
                <span>{entry.card_id}</span>
                {entry.reason && <span>{entry.reason}</span>}
                <code>{entry.entry_hash.slice(0, 18)}…</code>
              </div>
              <ChevronRight size={19} />
            </article>
          ))}
        </div>
      )}
      <p className="muted">{t("unsigned")}</p>
    </section>
  );
}

function EvaluationStep() {
  const { t, report, loadEval, busy } = useConsoleView();
  return (
    <section className="work-panel">
      <div className="panel-title">
        <span className="kicker">{t("evaluation")}</span>
        <h2>{t("evalTitle")}</h2>
        <p>{t("evalSub")}</p>
        {MOCK && <p className="recorded-source"><strong>{t("recordedRun")}</strong> · <a href="/reference/eval_report.json">{t("sourceReport")}</a></p>}
      </div>
      {!report ? (
        <button className="button primary" onClick={loadEval} disabled={busy}>
          {busy ? t("loading") : t("retry")}
        </button>
      ) : (
        <EvalView report={report} />
      )}
    </section>
  );
}

function CrewView(p: {
  task: TaskSpec;
  roster: RosterResult;
  all: RosterBoth | null;
  options: RosterOptions;
  setOptions: (o: RosterOptions) => void;
  build: () => void;
  busy: boolean;
  dropout: DropoutResult | null;
  doDrop: (id: string) => void;
  candidates: Volunteer[];
  whyId: string;
  setWhyId: (id: string) => void;
  askWhy: () => void;
  counter: Counterfactual | null;
  copied: boolean;
  setCopied: (b: boolean) => void;
  next: () => void;
}) {
  const { t, lang } = useUi();
  const [shareUrl, setShareUrl] = useState("");
  const ready = p.roster.ready === true;
  const reducedMotion = useReducedMotion();
  const requests = p.roster.recruit_requests ?? [];
  const roleNames = Object.fromEntries(p.task.roles.map((r) => [r.id, r.role]));
  async function copyRequest(r: (typeof requests)[number]) {
    const text = `${r.needed} ${r.role}; ${r.skills.join(", ")}; ${r.slot}; ${r.area}; ${r.max_travel_km} km. ${r.reason}`;
    await navigator.clipboard.writeText(text);
    p.setCopied(true);
    setTimeout(() => p.setCopied(false), 1800);
  }
  return (
    <div className="crew-view">
      <VerdictPanel
        roster={p.roster}
        title={p.task.title}
        block={p.task.block}
      />
      <section className="share-panel">
        <button className="button outline" onClick={async () => {
          try { const result = await api.share(p.task.id); const url = `${location.origin}/drive/${result.share_key}`; await navigator.clipboard.writeText(url); setShareUrl(url); }
          catch (e) { window.alert(errorText(e)); }
        }}>{t("shareDrive")}</button>
        {shareUrl && <a href={shareUrl}>{shareUrl}</a>}
      </section>
      {!ready && p.roster.undecided !== true && (
        <RecruitRequests
          requests={requests}
          onCopy={copyRequest}
          copied={p.copied}
        />
      )}
      <AnimatePresence>
        {p.dropout && (
          <motion.div
            className={
              "dropout-result " +
              (p.dropout.healed_with_standby ? "good" : "bad")
            }
            role="status"
            initial={reducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: reducedMotion ? 0 : 0.25 }}
          >
            <UserRoundX size={23} />
            <div>
              <strong>
                {p.dropout.healed_with_standby ? t("healed") : t("notHealed")}
              </strong>
              <p>
                {p.dropout.replacement_volunteer_id ??
                  p.dropout.uncovered_role_ids
                    .map((id) => roleNames[id] ?? id)
                    .join(", ")}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <section className="work-panel">
        <div className="panel-title compact">
          <span className="kicker">{t("crew")}</span>
          <h2>{t("crewBoard")}</h2>
        </div>
        <div className="crew-board">
          {p.task.roles.map((r) => {
            const assigned = p.roster.assignments.filter(
              (a) => a.role_id === r.id,
            );
            const standbys = p.roster.standby.filter((s) =>
              s.covers_role_ids.includes(r.id),
            );
            return (
              <article className="crew-role" key={r.id}>
                <div className="crew-role-head">
                  <span>{r.role}</span>
                  <span
                    className={
                      "tag " + (r.priority === "must" ? "must-tag" : "")
                    }
                  >
                    {t(r.priority)}
                  </span>
                </div>
                {assigned.length ? (
                  assigned.map((a) => (
                    <div className="crew-person" key={a.volunteer_id}>
                      <span className="avatar">
                        {a.volunteer_name.slice(0, 1)}
                      </span>
                      <div>
                        <strong>{a.volunteer_name}</strong>
                        <small>{a.reasons.join(" · ")}</small>
                      </div>
                      <button
                        disabled={p.busy}
                        title={t("drop")}
                        aria-label={`${t("drop")} ${a.volunteer_name}`}
                        onClick={() => p.doDrop(a.volunteer_id)}
                      >
                        <UserRoundX size={18} />
                      </button>
                    </div>
                  ))
                ) : (
                  <p className="empty-role">{t("noAssignment")}</p>
                )}
                {standbys.map((s) => (
                  <div className="standby-person" key={s.volunteer_id}>
                    <span>↳ {t("standby")}</span>
                    <strong>{s.volunteer_name}</strong>
                    <small>{s.reason}</small>
                  </div>
                ))}
              </article>
            );
          })}
        </div>
      </section>
      <section className="work-panel">
        <div className="panel-title compact">
          <span className="kicker">{t("compare")}</span>
          <h2>{t("compare")}</h2>
          {p.dropout && <p>{t("originalSolve")}</p>}
        </div>
        <div className="comparison-grid">
          {methodKeys.map(({ key, label }) => {
            const m = p.all?.[key]?.metrics;
            return (
              <article key={key} className={key === "cp_sat" ? "featured" : ""}>
                <span className="small-label">{t(label)}</span>
                <strong>
                  {p.all?.[key]?.undecided ? t("verdictUndecided") : p.all?.[key]?.ready ? t("verdictReady") : t("verdictNo")}
                </strong>
                <div>
                  <span>{t("coverage")}</span>
                  <b>{m ? formatPercent(m.role_coverage, lang) : "—"}</b>
                </div>
                <div>
                  <span>{t("robustness")}</span>
                  <b>{m ? formatPercent(m.robustness, lang) : "—"}</b>
                </div>
                <div>
                  <span>{t("repeat")}</span>
                  <b>{m ? formatPercent(m.repeat_pick_share, lang) : "—"}</b>
                </div>
                <div>
                  <span>{t("gini")}</span>
                  <b>{m ? formatNumber(m.exposure_gini, lang, 2) : "—"}</b>
                </div>
              </article>
            );
          })}
        </div>
      </section>
      <section className="work-panel">
        <div className="panel-title compact">
          <h2>{t("plannerOptions")}</h2>
        </div>
        <div className="option-grid">
          {(
            [
              ["opted_in_only", "optIn"],
              ["fairness", "fairRotation"],
              ["resilience", "standbyOpt"],
              ["mentor_pairing", "mentorOpt"],
            ] as const
          ).map(([key, label]) => (
            <label className="toggle-row" key={key}>
              <span>{t(label)}</span>
              <input
                type="checkbox"
                checked={p.options[key]}
                onChange={(e) =>
                  p.setOptions({ ...p.options, [key]: e.target.checked })
                }
              />
            </label>
          ))}
        </div>
        <button className="button outline" onClick={p.build} disabled={p.busy}>
          <RotateCcw size={17} />
          {p.busy ? t("building") : t("rerun")}
        </button>
        <div className="safety-info">
          <ShieldCheck size={20} />
          <span>{t("checkedRule")}</span>
          <span>
            {t("novice")}: {formatNumber(p.roster.metrics.novices, lang)} ·{" "}
            {t("mentor")}: {formatNumber(p.roster.metrics.mentor_pairs, lang)}
          </span>
        </div>
      </section>
      <section className="work-panel why-panel">
        <div className="panel-title compact">
          <h2>{t("whyNot")}</h2>
        </div>
        <div className="why-controls">
          <select
            aria-label={t("selectVolunteer")}
            value={p.whyId}
            onChange={(e) => p.setWhyId(e.target.value)}
          >
            <option value="">{t("selectVolunteer")}</option>
            {p.candidates.map((v) => (
              <option key={v.id} value={v.id}>
                {v.display_name} · {v.block}
              </option>
            ))}
          </select>
          <button
            className="button outline"
            disabled={!p.whyId || p.busy}
            onClick={p.askWhy}
          >
            {t("askWhy")}
          </button>
        </div>
        {p.counter && (
          <div className="counter-result" role="status">
            <strong>{p.counter.volunteer_name}</strong>
            <p>{p.counter.narrative}</p>
            {p.counter.blocking_reasons.map((x, i) => (
              <p key={i}>{x}</p>
            ))}
          </div>
        )}
      </section>
      <div className="panel-actions">
        <button className="button primary" onClick={p.next}>
          {t("evidence")}
          <ArrowRight size={17} />
        </button>
      </div>
    </div>
  );
}
function EvalView({ report }: { report: EvalReport }) {
  const { t, lang } = useUi();
  const metrics: [keyof EvalReport["summary"][string], Key][] = [
    ["ready", "readyMetric"],
    ["role_coverage", "coverage"],
    ["robustness", "robustness"],
    ["repeat_pick_share", "repeat"],
    ["exposure_gini", "gini"],
  ];
  return (
    <div className="eval-view">
      <div className="eval-head">
        <span>{t("synthetic")}</span>
        <strong>
          {formatNumber(report.n_tasks, lang)} {t("drives")} ·{" "}
          {formatNumber(report.n_volunteers, lang)} {t("volunteers")}
        </strong>
      </div>
      {metrics.map(([metric, label]) => (
        <section className="eval-metric" key={metric}>
          <h3>{t(label)}</h3>
          <Suspense fallback={<div className="eval-chart-placeholder" />}>
            <EvaluationChart report={report} metric={metric} />
          </Suspense>
          <div className="eval-values">
            {methodKeys.map(({ key, label: ml }) => {
              const value = report.summary[key]?.[metric] ?? 0;
              const ci = report.ci95[key]?.[metric];
              return (
                <div className="eval-value-row" key={key}>
                  <span>{t(ml)}</span>
                  <strong>
                    {metric === "exposure_gini"
                      ? formatNumber(value, lang, 2)
                      : formatPercent(value, lang)}
                  </strong>
                  {ci && (
                    <small>
                      {t("ci95")} [{formatNumber(ci[0], lang, 2)},{" "}
                      {formatNumber(ci[1], lang, 2)}]
                    </small>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}
      <div className="misses">
        <h3>{t("misses")}</h3>
        {report.misses.length ? (
          <ul>
            {report.misses.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        ) : (
          <p>{t("noMisses")}</p>
        )}
      </div>
    </div>
  );
}
