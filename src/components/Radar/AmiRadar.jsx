import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight, Bookmark, Check, ChevronDown, Clock3, Plus, Radar, RefreshCw,
  Search, SlidersHorizontal, TrendingUp, X,
} from "lucide-react";
import { useVerifiedAuth } from "../../hooks/useVerifiedAuth";
import { openLogin, useEdition, useProfile } from "./useRadar";
import { editionDue, rank, searchRows, select, topics } from "./ranking";
import Story from "./Story";
import "./radar.css";

const tabs = [
  ["daily", "Daily five", Radar], ["trending", "Trending", TrendingUp],
  ["latest", "Latest", Clock3], ["saved", "Saved", Bookmark],
];

function Dial() {
  return (
    <svg className="ar-dial" viewBox="0 0 320 240" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="ar-beam" x1="0" x2="1" y1="1" y2="0">
          <stop stopColor="#4ef4d7" stopOpacity="0" />
          <stop offset="1" stopColor="#4ef4d7" stopOpacity=".52" />
        </linearGradient>
      </defs>
      <g stroke="#78e9ef" strokeOpacity=".3">
        {[33, 63, 93, 123, 153].map(r => <circle key={r} cx="160" cy="120" r={r} />)}
        <circle cx="160" cy="120" r="104" strokeDasharray="1.5 5" strokeWidth="5" />
        <path d="M0 120h320M160 0v240M40 0l240 240M40 240L280 0" strokeDasharray="2 5" />
      </g>
      <path d="M160 120 203 6a122 122 0 0 1 64 54Z" fill="url(#ar-beam)" />
      <path d="M160 120 267 60" stroke="#a6fff0" strokeWidth="1.4" />
      {[[160,120],[211,91],[96,81],[128,172],[227,180],[64,138]].map(([x,y], i) => (
        <g key={x} fill={i === 2 ? "#ffcf7c" : "#72f8d7"}>
          <circle cx={x} cy={y} r={i === 1 ? 13 : 8} opacity=".16" />
          <circle cx={x} cy={y} r={i === 1 ? 5 : 3} />
        </g>
      ))}
    </svg>
  );
}

function Preferences({ account, loggedIn, onReset }) {
  const { profile, change, status } = account;
  const interests = profile.interests;
  const [reset, setReset] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [tuning, setTuning] = useState(false);
  const count = profile.entries.filter(e => e.vote).length;
  return (
    <aside className="ar-side" aria-label="Personalisation">
      <button className="ar-mobile-tune" type="button" aria-expanded={tuning}
        aria-controls="ar-preferences" onClick={() => setTuning(!tuning)}>
        <SlidersHorizontal size={16} />
        {loggedIn ? "Your interests" : "Personalise your feed"}
        {!!interests.length && <span>{interests.length} selected</span>}
        <ChevronDown size={16} />
      </button>
      <div id="ar-preferences" className={tuning ? "ar-options ar-open" : "ar-options"}>
      <section className="ar-panel ar-settings">
        <h2><SlidersHorizontal size={18} /> Your interests</h2>
        {loggedIn ? (
          <>
            <p>Choose topics to see more of them in your daily five.</p>
            <div className="ar-pills">
              {Object.entries(topics).map(([id, name]) => {
                const on = interests.includes(id);
                const Mark = on ? Check : Plus;
                return <button key={id} type="button" aria-pressed={on} disabled={status !== "ready"}
                  onClick={() => change("topics", on ? interests.filter(t => t !== id) : [...interests, id])}>
                  <Mark size={13} /> {name}
                </button>;
              })}
            </div>
            <p className="ar-learning">{count ? "Learning from " + count + (count === 1 ? " rating" : " ratings") : "Use the thumbs to tune your feed."}</p>
            {(interests.length > 0 || profile.entries.length > 0) && (reset ? (
              <div className="ar-confirm">
                <p>Clear your bookmarks, ratings and interests across devices?</p>
                <button className="ar-link" type="button" onClick={() => setReset(false)}>Cancel</button>
                <button className="ar-link" type="button" disabled={status !== "ready"}
                  onClick={async () => { if (await change("reset")) { setReset(false); onReset(); } }}>Clear all</button>
              </div>
            ) : <button className="ar-link" type="button" onClick={() => setReset(true)}>Reset my Radar</button>)}
          </>
        ) : (
          <>
            <p>Sign in to follow topics, save projects and tailor your daily five across devices.</p>
            <button type="button" className="ar-cta" onClick={openLogin}>Sign in to personalise <ArrowUpRight size={16} /></button>
          </>
        )}
      </section>
      <section className="ar-panel ar-about">
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          How picks work <ChevronDown size={16} />
        </button>
        {expanded && <div>
          <p>Each morning we collect projects that people share on Hacker News. Quoted text comes from the maker. Select the points or comment count to open the discussion.</p>
          <p>Daily five balances fresh projects, discussion, your interests and ratings. Trending favours recent activity. Latest lists the newest first.</p>
          <p>Past 7 days adds projects from earlier editions. The week ends at the last update. Points and comments reflect the last time a project appeared.</p>
          <p>Choose Similar to explore related projects without signing in. We compare titles with MiniLM and look for shared topics and keywords.</p>
          <p>Signed-in ratings tune a small ranking model in this browser. Your account stores up to 80 ratings and 60 bookmarks. Your feedback stays out of the public model.</p>
          <a className="ar-link" href="https://news.ycombinator.com/show" target="_blank" rel="noopener noreferrer">Visit Show HN ↗</a>
        </div>}
      </section>
      </div>
    </aside>
  );
}

const collections = [
  ["bookmarks", "Bookmarks", entry => entry.saved],
  ["likes", "Liked", entry => entry.vote === 1],
  ["dislikes", "Disliked", entry => entry.vote === -1],
];

function Feedback({ action, dismiss, apply, busy }) {
  useEffect(() => {
    if (!action || action.confirm || busy) return;
    const timer = setTimeout(dismiss, 8500);
    return () => clearTimeout(timer);
  }, [action, busy, dismiss]);
  if (!action) return null;
  return (
    <div className="ar-feedback" role="status">
      <div>
        <b>{action.message}</b>
        <span>{action.item.title}</span>
      </div>
      {!action.done && <button type="button" disabled={busy} onClick={apply}>{action.confirm || "Undo"}</button>}
      <button type="button" aria-label="Dismiss" onClick={dismiss}><X size={16} /></button>
    </div>
  );
}

function Reader({ token, edition, status, retry, resume, remember }) {
  const account = useProfile(token);
  const { profile, change } = account;
  const loggedIn = !!token && account.status !== "expired";
  const busy = ["loading", "saving", "error"].includes(account.status);
  const [tab, setTab] = useState(resume?.tab || "daily");
  const [query, setQuery] = useState(resume?.query || "");
  const [topic, setTopic] = useState(resume?.topic || "");
  const [week, setWeek] = useState(!!resume?.week);
  const [hideRated, setHideRated] = useState(false);
  const [limit, setLimit] = useState(resume?.limit || 10);
  const [collection, setCollection] = useState("bookmarks");
  const [pending, setPending] = useState(null);
  const [action, setAction] = useState(() => resume?.pending?.expires > Date.now() ? resume.pending : null);
  const feedTop = useRef(null);
  const now = Math.floor(Date.now() / 1000);
  const editionTime = edition?.generated;
  const library = tab === "saved";
  const stale = status === "ready" && editionTime && editionDue(editionTime, now, 90 * 60);
  const hasArchive = !!edition?.archive.length;
  const weekly = week && hasArchive && !library && tab !== "daily";
  const canHide = loggedIn && !library && tab !== "daily" && profile.entries.some(e => e.vote);
  const unrated = canHide && hideRated;

  // Only the visitor's public view can cross sign-in. A new account mounts an
  // empty reader, and a guest's requested action always needs confirmation.
  useEffect(() => {
    remember(token ? null : { tab, query, topic, week, limit, pending });
  }, [remember, token, tab, query, topic, week, limit, pending]);

  const { candidates, history } = useMemo(() => {
    const stories = weekly ? [...edition.stories, ...edition.archive] : edition?.stories || [];
    const ids = new Set(stories.map(item => item.id));
    const archive = profile.entries.filter(e => !ids.has(e.id));
    const all = rank([...stories, ...archive], profile, editionTime || 0);
    const byId = new Map(all.map(row => [row.item.id, row]));
    return { candidates: all.slice(0, stories.length), history: profile.entries.map(e => byId.get(e.id)) };
  }, [edition, editionTime, profile, weekly]);

  const saved = profile.entries.filter(e => e.saved);
  const current = collections.find(([id]) => id === collection);
  const pool = useMemo(() => {
    if (library) return history.filter(current[2]);
    return unrated ? candidates.filter(row => !row.vote) : candidates;
  }, [candidates, history, library, current, unrated]);
  const hasFilter = !!(topic || query.trim() || unrated);
  const searchAll = tab === "daily" && hasFilter;
  const filtered = searchRows(pool, query, topic);
  const rows = library ? filtered : select(filtered, searchAll ? "latest" : tab);
  const handleAction = async (type, value, item) => {
    if (!loggedIn) {
      if (!token) setPending({ type, value, item, expires: Date.now() + 300000,
        message: "Continue where you left off",
        confirm: type === "saved" ? "Save" : value === 1 ? "More like this" : "Less like this" });
      openLogin();
      return;
    }
    const previous = profile.entries.find(e => e.id === item.id)?.[type] ?? (type === "saved" ? false : 0);
    if (previous === value) { setAction(null); return; }
    const updated = await change(type, value, item);
    if (updated) {
      const message = type === "saved" ? (value ? "Project saved" : "Bookmark removed")
        : value === 1 ? "We’ll show more like this" : value === -1 ? "We’ll show fewer like this" : "Rating removed";
      setAction({ type, value: previous, item, message, version: updated.version });
    } else setAction(null);
  };
  const applyAction = async () => {
    const { type, value, item, confirm } = action;
    if (confirm) return handleAction(type, value, item);
    await change(type, value, item);
    setAction(null);
  };
  const retrySync = async () => {
    const pendingChange = account.unconfirmed;
    // A lost response can mean the server already committed the write.
    // Reconcile with a read. Only a second explicit click may send it again.
    const currentProfile = await account.retry();
    if (!currentProfile || !pendingChange) return;
    const { type, item, value } = pendingChange;
    const actual = currentProfile.entries.find(e => e.id === item.id)?.[type] ?? (type === "saved" ? false : 0);
    if (actual === value) {
      setAction({ message: "Change confirmed", item, version: currentProfile.version, done: true });
    } else {
      const confirm = type === "saved" ? (value ? "Save" : "Remove") :
        value === 1 ? "More like this" : value === -1 ? "Less like this" : "Clear rating";
      setAction({ type, value, item, message: "Change wasn’t saved. Try again?", confirm, version: currentProfile.version });
    }
  };
  const clearFilters = () => { setTopic(""); setQuery(""); setHideRated(false); setLimit(10); };
  const switchTab = next => {
    if (library || next === "saved" || next === "daily") { clearFilters(); setWeek(false); }
    setTab(next); setCollection("bookmarks"); setLimit(10); setAction(null);
  };
  const changeRange = includeArchive => {
    if (includeArchive && tab === "daily") setTab("latest");
    setWeek(includeArchive);
    setLimit(10);
  };
  const showEdition = () => {
    switchTab("latest");
    feedTop.current?.scrollIntoView?.({ block: "start" });
    feedTop.current?.querySelector('[data-view="latest"]')?.focus({ preventScroll: true });
  };
  const waiting = (!library && !edition && status === "loading")
    || (library && account.status === "loading");
  const alreadyDone = action?.confirm && profile.entries.some(e => e.id === action.item.id && e[action.type] === action.value);
  const showAction = loggedIn && !alreadyDone && !account.notice && ["ready", "saving"].includes(account.status)
    && (action?.version == null || action.version === profile.version);
  return (
    <div className="ar-layout" onClickCapture={() => { if (pending) setPending(null); }}>
      <Preferences account={account} loggedIn={loggedIn} onReset={() => { setAction(null); setCollection("bookmarks"); clearFilters(); }} />
      <section className="ar-main" aria-label="Discover projects" ref={feedTop}>
        <div className="ar-tabs" role="group" aria-label="Feed">
          {tabs.map(([id, name, Icon]) => (
            <button key={id} data-view={id} type="button" aria-pressed={tab === id} onClick={() => switchTab(id)}>
              <Icon size={16} />{name}{id === "saved" && !!saved.length && <span>{saved.length}</span>}
            </button>
          ))}
        </div>
        {library && loggedIn && <div className="ar-collections" role="group" aria-label="Your library">
          {collections.map(([id, name, matches]) => (
            <button key={id} type="button" aria-pressed={collection === id}
              onClick={() => { setCollection(id); clearFilters(); }}>
              {name} <span>{profile.entries.filter(matches).length}</span>
            </button>
          ))}
        </div>}
        {(!library || loggedIn) && <div className="ar-controls">
          <label className="ar-search">
            <Search size={17} />
            <input type="search" aria-label="Search projects" maxLength={120}
              placeholder={library ? "Search " + current[1].toLowerCase() : "Search projects"}
              value={query} onChange={e => { setQuery(e.target.value); setLimit(10); setPending(null); }} />
          </label>
          <label className="ar-select">
            <select aria-label="Filter by topic" value={topic} onChange={e => { setTopic(e.target.value); setLimit(10); }}>
              <option value="">All topics</option>
              {Object.entries(topics).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
            <ChevronDown size={15} />
          </label>
        </div>}
        {!library && (hasArchive || canHide) && <div className="ar-range">
          {hasArchive && <div role="group" aria-label="Project dates">
            <button type="button" aria-pressed={!weekly} onClick={() => changeRange(false)}>
              This edition <span>{edition.stories.length}</span>
            </button>
            <button type="button" aria-pressed={weekly} onClick={() => changeRange(true)}>
              Past 7 days <span>{edition.stories.length + edition.archive.length}</span>
            </button>
          </div>}
          {canHide && <label>
            <input type="checkbox" checked={unrated} onChange={e => { setHideRated(e.target.checked); setLimit(10); }} />
            Hide rated
          </label>}
        </div>}
        <div className="ar-messages" role="status">
          {hasFilter && !waiting && <p>{searchAll ? "Full edition · " : ""}{rows.length} {rows.length === 1 ? "match" : "matches"}
            <button type="button" onClick={clearFilters}>Clear filters</button></p>}
          {status === "offline" && !library && <p>
            {edition ? "Showing the last available edition." : "Couldn’t load the latest edition."}
            <button type="button" onClick={retry}>Retry</button></p>}
          {stale && !library && <p>The next edition is delayed. Showing the last update. <button type="button" onClick={retry}>Check again</button></p>}
          {account.status === "loading" && <p>Syncing your preferences…</p>}
          {account.status === "error" && !account.unconfirmed && <p>Couldn’t sync your account. <button type="button" onClick={retrySync}>Retry sync</button></p>}
          {account.status === "expired" && <p>Session expired. <button type="button" onClick={openLogin}>Sign in again</button></p>}
        </div>
        {account.status === "error" && account.unconfirmed && <div className="ar-feedback" role="alert">
          <div><b>Couldn’t confirm your change.</b><span>{account.unconfirmed.item.title}</span></div>
          <button type="button" onClick={retrySync}>Retry sync</button>
        </div>}
        {account.notice && <div className="ar-feedback" role="alert">
          <div><b>{account.notice}</b></div>
          <button type="button" aria-label="Dismiss" onClick={account.dismiss}><X size={16} /></button>
        </div>}
        {showAction && <Feedback action={action} busy={busy} dismiss={() => setAction(null)} apply={applyAction} />}
        {rows.slice(0, limit).map((row, i) => <Story key={row.item.id} row={row} candidates={unrated ? pool : candidates} weekly={weekly}
          now={now} busy={busy} daily={tab === "daily" && !searchAll} index={i} change={handleAction} />)}
        {!rows.length && <div className="ar-empty">
          {waiting ? "Finding projects…" : library && !loggedIn ?
            <button type="button" className="ar-link" onClick={openLogin}>Sign in to view your bookmarks</button> :
            library && account.status === "error" ? "Your library is temporarily unavailable." :
            hasFilter ? "No projects match these filters." : library ?
              collection === "bookmarks" ? "Projects you bookmark will appear here." : "Projects you rate with the thumbs will appear here." :
            edition ? "No more daily picks. Check Latest for all projects." : "This edition is unavailable."}
        </div>}
        {limit < rows.length && <button type="button" className="ar-more" onClick={() => setLimit(l => l + 10)}>
          Show more <span>· {rows.length - limit} left</span><ChevronDown size={16} /></button>}
        {tab === "daily" && !searchAll && !!edition &&
          <button type="button" className="ar-more" onClick={showEdition}>Explore all {edition.stories.length} projects <ArrowUpRight size={16} /></button>}
      </section>
    </div>
  );
}

export default function AmiRadar() {
  const { isAuthenticated } = useVerifiedAuth();
  const token = isAuthenticated ? localStorage.getItem("token") : null;
  const [guestView, setGuestView] = useState(null);
  const feed = useEdition();
  const date = feed.edition && new Date(feed.edition.generated * 1000);
  const checking = feed.status === "loading";
  useEffect(() => {
    document.body.classList.add("amiverse-premium-light-page", "amiradar-active");
    return () => document.body.classList.remove("amiverse-premium-light-page", "amiradar-active");
  }, []);
  return (
    <div className="ar-wrap">
      <div className="ar-page">
        <header className="ar-hero">
          <Dial />
          <div className="ar-headline">
            <div className="ar-kicker"><span /> Show HN {date && " · " + date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</div>
            <h1>Ami<span>Radar</span></h1>
            <p>Five tech projects to explore each morning.</p>
            <div className="ar-edition" role="status">
              {checking ? "Checking for new projects…" : date ?
                <>{feed.edition.stories.length} projects · {feed.status === "offline" ? "Cached" : "Updated"}{" "}
                  <time dateTime={date.toISOString()}>{date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time></>
                : "Edition unavailable"}
            </div>
          </div>
          <button type="button" title="Check for a new edition" aria-label="Refresh edition" disabled={checking} onClick={feed.retry}>
            <RefreshCw size={16} />
          </button>
        </header>
        <Reader key={token || "guest"} token={token} resume={token ? guestView : null} remember={setGuestView} {...feed} />
      </div>
    </div>
  );
}
