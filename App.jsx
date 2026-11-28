import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Droplet,
  Droplets,
  Heart,
  LogOut,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import { buildMonthlySeries } from "./chartData.js";

const slots = [
  { value: "morning", label: "Morning (fasting)", short: "Morning", time: "Before breakfast", icon: "☀" },
  { value: "after_breakfast", label: "After breakfast", short: "After breakfast", time: "After your first meal", icon: "◒" },
  { value: "after_lunch", label: "After lunch", short: "After lunch", time: "After your midday meal", icon: "☼" },
  { value: "after_dinner", label: "After dinner", short: "After dinner", time: "After your evening meal", icon: "☾" },
];

const reportOptions = [
  { id: "daily", label: "Daily" },
  { id: "mtd", label: "Month to date" },
  { id: "monthly", label: "Last month" },
];

function localDate(value = new Date()) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function prettyDate(date, options = { month: "long", day: "numeric", year: "numeric" }) {
  if (!date) return "";
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

function rangeLabel(range, reportType) {
  if (!range) return "";
  if (range.start === range.end) return prettyDate(range.start);
  const start = new Date(`${range.start}T00:00:00Z`);
  const end = new Date(`${range.end}T00:00:00Z`);
  const sameMonth = start.getUTCMonth() === end.getUTCMonth() && start.getUTCFullYear() === end.getUTCFullYear();
  if (sameMonth) {
    const month = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(start);
    return `${month} ${start.getUTCDate()} – ${end.getUTCDate()}, ${end.getUTCFullYear()}`;
  }
  if (reportType === "monthly") {
    return `${new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(start)} 1 – ${new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(end)} ${end.getUTCDate()}, ${end.getUTCFullYear()}`;
  }
  return `${prettyDate(range.start, { month: "short", day: "numeric" })} – ${prettyDate(range.end, { month: "short", day: "numeric", year: "numeric" })}`;
}

function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <Droplet className="brand-droplet" size={19} fill="currentColor" />
      <Activity className="brand-pulse" size={14} />
    </span>
  );
}

function App() {
  const [token, setToken] = useState(() => localStorage.getItem("sweety_token"));
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(Boolean(localStorage.getItem("sweety_token")));
  const [authMode, setAuthMode] = useState("login");
  const [date, setDate] = useState(localDate());
  const [reportType, setReportType] = useState("daily");
  const [readings, setReadings] = useState([]);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [pageError, setPageError] = useState("");
  const [modal, setModal] = useState(null);
  const [dashboardEntering, setDashboardEntering] = useState(false);

  const api = useCallback(async (path, options = {}) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let response;
    try {
      response = await fetch(`/api${path}`, {
        ...options,
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...options.headers,
        },
      });
    } catch (error) {
      if (error.name === "AbortError") {
        throw new Error("The server took too long to respond. Check that the API and PostgreSQL are running, then try again.");
      }
      throw new Error("Can't reach the Sweety server. Start the API and PostgreSQL, then try again.");
    } finally {
      clearTimeout(timeout);
    }
    if (response.status === 204) return null;
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error("The Sweety API returned an invalid response. Check that the API and PostgreSQL are running.");
    }
    if (!response.ok) throw new Error(data.error || "Something went wrong. Please try again.");
    return data;
  }, [token]);

  useEffect(() => {
    if (!token) {
      setAuthLoading(false);
      return;
    }
    let active = true;
    api("/auth/me")
      .then(({ user: currentUser }) => {
        if (active) setUser(currentUser);
      })
      .catch(() => {
        localStorage.removeItem("sweety_token");
        if (active) {
          setToken(null);
          setUser(null);
        }
      })
      .finally(() => active && setAuthLoading(false));
    return () => { active = false; };
  }, [api, token]);

  const loadDashboard = useCallback(async () => {
    if (!token || !user) return;
    setLoading(true);
    setPageError("");
    try {
      const [dayData, reportData] = await Promise.all([
        api(`/readings?date=${date}`),
        api(`/reports?type=${reportType}&date=${date}`),
      ]);
      setReadings(dayData.readings);
      setReport(reportData);
    } catch (error) {
      setPageError(error.message);
    } finally {
      setLoading(false);
    }
  }, [api, date, reportType, token, user]);

  useEffect(() => { loadDashboard(); }, [loadDashboard]);

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    return "Good evening";
  }, []);

  async function handleAuth(form) {
    const result = await api(`/auth/${authMode === "register" ? "register" : "login"}`, {
      method: "POST",
      body: JSON.stringify(form),
    });
    localStorage.setItem("sweety_token", result.token);
    setDashboardEntering(true);
    setToken(result.token);
    setUser(result.user);
    setPageError("");
  }

  function signOut() {
    localStorage.removeItem("sweety_token");
    setDashboardEntering(false);
    setToken(null);
    setUser(null);
    setReadings([]);
    setReport(null);
  }

  async function saveReading(form) {
    const editing = modal?.reading;
    await api(editing ? `/readings/${editing.id}` : "/readings", {
      method: editing ? "PUT" : "POST",
      body: JSON.stringify(form),
    });
    setModal(null);
    await loadDashboard();
  }

  async function deleteReading(reading) {
    if (!window.confirm(`Delete your ${slots.find((slot) => slot.value === reading.slot)?.short} reading?`)) return;
    try {
      await api(`/readings/${reading.id}`, { method: "DELETE" });
      await loadDashboard();
    } catch (error) {
      setPageError(error.message);
    }
  }

  if (authLoading) {
    return <div className="loading-screen"><BrandMark /><span>Getting your space ready…</span></div>;
  }
  if (!user) {
    return <AuthScreen mode={authMode} setMode={setAuthMode} onSubmit={handleAuth} />;
  }

  const summary = report?.summary;
  const today = localDate();
  const hasReadings = readings.length > 0;
  const reportHeading = reportType === "daily" ? "Your daily overview" : reportType === "mtd" ? "Month to date" : "Last month";
  const chartReadings = report?.readings ?? [];
  const monthlySeries = report?.range
    ? buildMonthlySeries(chartReadings, report.range.start, report.range.end)
    : [];
  const chartPoints = reportType === "daily"
    ? chartReadings.map((reading) => ({
      id: reading.id,
      value: Number(reading.value),
      label: slots.find((slot) => slot.value === reading.slot)?.short.replace("After ", "") ?? "",
      title: slots.find((slot) => slot.value === reading.slot)?.short ?? "",
    }))
    : monthlySeries;
  const lineLabels = chartPoints.filter((point, index) =>
    index === 0 || index === chartPoints.length - 1 || Number(point.label) % 5 === 0,
  );

  return (
    <div className={`app-shell${dashboardEntering ? " dashboard-entering" : ""}`}>
      <header className="topbar">
        <a className="brand" href="#" aria-label="Sweety home">
          <BrandMark />
          <span>sweety<span className="brand-period">.</span></span>
        </a>
        <div className="topbar-right">
          <div className="user-chip"><span className="avatar">{user.name?.charAt(0).toUpperCase()}</span><span>{user.name}</span><ChevronDown size={15} /></div>
          <button className="icon-button logout-button" type="button" onClick={signOut} aria-label="Log out" title="Log out"><LogOut size={17} /></button>
        </div>
      </header>

      <main className="main-content">
        <section className="welcome-row">
          <div>
            <p className="eyebrow">{prettyDate(today, { weekday: "long", month: "long", day: "numeric" })}</p>
            <h1>{greeting}, {user.name?.split(" ")[0]} <span className="wave">✦</span></h1>
            <p className="welcome-copy">A little check-in goes a long way. How are you feeling today?</p>
          </div>
          <button className="primary-button add-reading-top" type="button" onClick={() => setModal({ reading: null })}>
            <Plus size={18} strokeWidth={2.5} /> Add a reading
          </button>
        </section>

        {pageError && <div className="notice error-notice" role="alert">{pageError}<button onClick={() => setPageError("")} aria-label="Dismiss error"><X size={16} /></button></div>}

        <section className="summary-grid" aria-label="Glucose summary">
          <div className="summary-card featured-card">
            <div className="card-heading"><span className="card-icon glucose-icon"><Droplets size={18} /></span><span>Average glucose</span><span className="period-tag">{reportType === "daily" ? "TODAY" : reportType === "mtd" ? "THIS MONTH" : "LAST MONTH"}</span></div>
            {summary?.count ? <div className="metric-row"><strong>{summary.average}</strong><span className="metric-unit">mg/dl</span></div> : <div className="metric-empty">— <span>mg/dl</span></div>}
            <div className="metric-foot"><span className="status-dot" />{summary?.count ? `${summary.count} ${summary.count === 1 ? "reading" : "readings"} recorded` : "No readings in this period yet"}</div>
            <div className="card-sparkle"><Sparkles size={25} /></div>
          </div>
          <MetricCard icon={<ArrowUpRight size={18} />} title="Highest" value={summary?.highest} count={summary?.count} accent="peach" />
          <MetricCard icon={<ArrowDownRight size={18} />} title="Lowest" value={summary?.lowest} count={summary?.count} accent="mint" />
          <div className="summary-card count-card">
            <div className="card-heading"><span className="card-icon count-icon"><Activity size={18} /></span><span>Readings</span></div>
            <div className="metric-row"><strong>{summary?.count ?? "—"}</strong><span className="metric-unit">total</span></div>
            <div className="metric-foot">{reportType === "daily" ? "For the selected day" : "In this report period"}</div>
          </div>
        </section>

        <section className="content-grid">
          <div className="panel readings-panel">
            <div className="panel-heading">
              <div><p className="section-kicker">YOUR LOG</p><h2>{date === today ? "Today’s readings" : "Readings for this day"}</h2></div>
              <button className="text-button" type="button" onClick={() => setModal({ reading: null })}><Plus size={16} /> Add new</button>
            </div>
            <div className="date-toolbar">
              <span className="date-icon"><CalendarDays size={16} /></span>
              <input aria-label="Select reading date" type="date" max={today} value={date} onChange={(event) => setDate(event.target.value)} />
              <span className="selected-date-label">{date === today ? "Today" : prettyDate(date, { month: "short", day: "numeric" })}</span>
            </div>
            {loading ? <div className="empty-state"><span className="loader" /> Loading your readings…</div> : hasReadings ? (
              <div className="reading-list">
                {readings.map((reading, index) => {
                  const slot = slots.find((item) => item.value === reading.slot);
                  return (
                    <article className="reading-row" key={reading.id} style={{ "--row-index": index }}>
                      <div className={`slot-icon slot-${index}`} aria-hidden="true">{slot?.icon}</div>
                      <div className="reading-info"><strong>{slot?.label}</strong><span>{slot?.time}</span></div>
                      <div className="reading-value">{reading.value}<small>mg/dl</small></div>
                      <div className="reading-actions">
                        <button className="mini-action" type="button" onClick={() => setModal({ reading })} aria-label={`Edit ${slot?.label} reading`}>Edit</button>
                        <button className="mini-action delete-action" type="button" onClick={() => deleteReading(reading)} aria-label={`Delete ${slot?.label} reading`}>Delete</button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="empty-state">
                <span className="empty-illustration"><Droplets size={23} /></span>
                <strong>No readings just yet</strong>
                <span>When you check in, your readings will show up here.</span>
                <button className="secondary-button" type="button" onClick={() => setModal({ reading: null })}><Plus size={16} /> Add your first reading</button>
              </div>
            )}
            {hasReadings && <div className="reading-progress"><div className="progress-track"><span style={{ width: `${Math.min(readings.length * 25, 100)}%` }} /></div><span>{readings.length} of 4 daily readings</span></div>}
          </div>

          <div className="panel report-panel">
            <div className="panel-heading report-heading">
              <div><p className="section-kicker">A CLOSER LOOK</p><h2>{reportHeading}</h2></div>
              <span className="report-heading-icon"><Activity size={18} /></span>
            </div>
            <div className="report-tabs" role="tablist" aria-label="Report period">
              {reportOptions.map((option) => (
                <button key={option.id} type="button" role="tab" aria-selected={reportType === option.id} className={reportType === option.id ? "active" : ""} onClick={() => setReportType(option.id)}>{option.label}</button>
              ))}
            </div>
            <div className="report-range"><CalendarDays size={15} />{report?.range ? rangeLabel(report.range, reportType) : "Loading period…"}</div>
            {summary?.count ? (
              <>
                <div
                  className={`report-chart${reportType === "daily" ? "" : " line-report-chart"}`}
                  role="img"
                  aria-label={reportType === "daily" ? "Blood glucose readings by time of day" : "Daily average glucose throughout the month"}
                >
                  <div className="chart-scale"><span>600</span><span>400</span><span>200</span><span>40</span></div>
                  <div className="chart-area">
                    <div className="chart-gridline line-one" /><div className="chart-gridline line-two" /><div className="chart-gridline line-three" />
                    {reportType === "daily" ? chartPoints.map((point, index) => (
                      <div className="chart-column" key={point.id} title={`${point.title}: ${point.value} mg/dl`}>
                        <span className="chart-bar" style={{ height: `${Math.max(8, (point.value / 600) * 100)}%`, animationDelay: `${index * 90}ms` }} />
                        <span className="chart-label">{point.label}</span>
                      </div>
                    )) : (
                      <>
                        <svg className="line-chart-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                          <polyline className="line-chart-path" points={chartPoints.map((point) => `${point.x},${point.y}`).join(" ")} />
                          {chartPoints.map((point) => (
                            <circle className="line-chart-point" key={point.id} cx={point.x} cy={point.y} r="1.5">
                              <title>{`${point.title}: ${point.value.toFixed(1)} mg/dl daily average`}</title>
                            </circle>
                          ))}
                        </svg>
                        {lineLabels.map((point) => (
                          <span className="chart-label line-chart-label" key={point.id} style={{ left: `${Math.min(96, Math.max(4, point.x))}%` }}>{point.label}</span>
                        ))}
                      </>
                    )}
                  </div>
                </div>
                <div className="report-note"><span className="note-check"><Check size={13} /></span><span>Your average is based on <strong>{summary.count} {summary.count === 1 ? "reading" : "readings"}</strong> in this period.</span></div>
              </>
            ) : (
              <div className="report-empty">
                <span className="report-empty-icon"><Activity size={21} /></span>
                <strong>No data for this period</strong>
                <span>Once you add a reading, your report will appear here.</span>
              </div>
            )}
          </div>
        </section>

        <footer className="app-footer"><span><Heart size={13} fill="currentColor" /> One day at a time.</span><button type="button" onClick={() => setPageError("Sweety helps you track readings and is not a substitute for medical advice.")}><CircleHelp size={14} /> About your numbers</button></footer>
      </main>

      {modal && <ReadingModal key={modal.reading?.id ?? "new"} reading={modal.reading} date={date} onClose={() => setModal(null)} onSave={saveReading} />}
    </div>
  );
}

function MetricCard({ icon, title, value, count, accent }) {
  return (
    <div className={`summary-card small-metric ${accent}`}>
      <div className="card-heading"><span className="card-icon">{icon}</span><span>{title}</span></div>
      {count ? <div className="metric-row"><strong>{value}</strong><span className="metric-unit">mg/dl</span></div> : <div className="metric-empty">— <span>mg/dl</span></div>}
      <div className="metric-foot">{count ? "For this period" : "No readings yet"}</div>
    </div>
  );
}

function AuthScreen({ mode, setMode, onSubmit }) {
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const registering = mode === "register";

  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await onSubmit(form);
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-left">
        <a className="brand auth-brand" href="#"><BrandMark /><span>sweety<span className="brand-period">.</span></span></a>
        <div className="auth-message">
          <span className="auth-overline"><span /> YOUR HEALTH, A LITTLE CLOSER</span>
          <h1>Small check-ins.<br /><span>Big peace of mind.</span></h1>
          <p>Keep your glucose journey in one gentle, easy-to-understand place.</p>
          <div className="auth-preview">
            <div className="preview-top"><span><Droplets size={16} /> YOUR DAILY SNAPSHOT</span><span className="preview-day">TODAY</span></div>
            <div className="preview-value">112 <small>mg/dl</small></div>
            <div className="preview-bottom"><span className="preview-pill"><Check size={12} /> Looking good</span><span>2 readings today</span></div>
            <div className="preview-bars"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>
          </div>
          <div className="auth-promise"><span className="promise-icon"><Heart size={14} fill="currentColor" /></span>Your health data is private and just for you.</div>
        </div>
        <div className="auth-copyright">A softer way to stay in the know.</div>
        <div className="auth-orb orb-one" /><div className="auth-orb orb-two" />
      </div>
      <div className="auth-right">
        <div className="auth-form-wrap">
          <div className="mobile-auth-brand"><BrandMark />sweety<span className="brand-period">.</span></div>
          <span className="form-eyebrow">{registering ? "LET’S GET STARTED" : "WELCOME BACK"}</span>
          <h2>{registering ? "Create your account" : "Welcome back"}</h2>
          <p className="form-subtitle">{registering ? "A calmer relationship with your numbers starts here." : "Your health journey is right where you left it."}</p>
          <form onSubmit={submit} className="auth-form">
            {registering && <label>Your name<input autoComplete="name" placeholder="e.g. Jamie Parker" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required minLength={2} /></label>}
            <label>Email address<input type="email" autoComplete="email" placeholder="you@example.com" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required /></label>
            <label>Password<input type="password" autoComplete={registering ? "new-password" : "current-password"} placeholder={registering ? "At least 8 characters" : "Enter your password"} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required minLength={registering ? 8 : undefined} /></label>
            {error && <div className="form-error" role="alert">{error}</div>}
            <button type="submit" className="primary-button auth-submit" disabled={busy}>{busy ? "One moment…" : registering ? "Create my account" : "Log in"}<ChevronRight size={18} /></button>
          </form>
          <div className="auth-switch">{registering ? "Already have an account?" : "New to Sweety?"}<button type="button" onClick={() => { setError(""); setMode(registering ? "login" : "register"); }}>{registering ? "Log in" : "Create an account"}</button></div>
          <div className="auth-privacy"><span className="privacy-lock">⌑</span> Your information is private, secure, and never shared.</div>
        </div>
      </div>
    </div>
  );
}

function ReadingModal({ reading, date, onClose, onSave }) {
  const [form, setForm] = useState({
    date: reading?.date ? String(reading.date).slice(0, 10) : date,
    slot: reading?.slot ?? "",
    value: reading?.value ?? "",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await onSave({ ...form, value: Number(form.value) });
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="reading-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-heading"><div><span className="modal-icon"><Droplets size={19} /></span><div><p className="section-kicker">{reading ? "UPDATE YOUR LOG" : "A QUICK CHECK-IN"}</p><h2 id="modal-title">{reading ? "Edit reading" : "Add a reading"}</h2></div></div><button className="icon-button" onClick={onClose} type="button" aria-label="Close"><X size={19} /></button></div>
        <p className="modal-intro">Just the numbers, no pressure. You can update this anytime.</p>
        <form className="reading-form" onSubmit={submit}>
          <label>Date <span className="field-note">No future dates</span><input type="date" max={localDate()} value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} required /></label>
          <label>Time of day<select value={form.slot} onChange={(event) => setForm({ ...form, slot: event.target.value })} required><option value="" disabled>Choose a time slot</option>{slots.map((slot) => <option key={slot.value} value={slot.value}>{slot.label}</option>)}</select></label>
          <label>Glucose level <span className="field-note">40–600 mg/dl</span><div className="value-input-wrap"><input type="number" inputMode="numeric" min="40" max="600" step="1" placeholder="e.g. 108" value={form.value} onChange={(event) => setForm({ ...form, value: event.target.value })} required /><span>mg/dl</span></div></label>
          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="modal-actions"><button type="button" className="secondary-button cancel-button" onClick={onClose}>Cancel</button><button type="submit" className="primary-button save-button" disabled={busy}>{busy ? "Saving…" : reading ? "Save changes" : "Save reading"}<Check size={16} /></button></div>
        </form>
        <div className="modal-footnote"><Heart size={13} /> Your readings are private and only visible to you.</div>
      </section>
    </div>
  );
}

export default App;
