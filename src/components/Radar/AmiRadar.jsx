import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight, ArrowBigUp, Atom, Bookmark, Check, ChevronDown, CircuitBoard,
  Clock3, Code2, Cpu, Database, Globe2, Layers, MessageSquare, Palette, Plus,
  Radar, RefreshCw, Search, SlidersHorizontal, ThumbsDown, ThumbsUp, Timer,
  TrendingUp, X,
} from "lucide-react";
import { useVerifiedAuth } from "../../hooks/useVerifiedAuth";
import { getSafeHttpsUrl } from "../../utils/safeUrl";
import { openLogin, useEdition, useProfile } from "./useRadar";
import { rank, select, topics } from "./ranking";
import "./radar.css";

const icons = {
  ai: Cpu, dev: Code2, data: Database, web: Globe2, science: Atom, hardware: CircuitBoard,
  productivity: Timer, creative: Palette, other: Layers,
};
const tabs = [
  ["daily", "Daily five", Radar], ["trending", "Trending", TrendingUp],
  ["latest", "Latest", Clock3], ["saved", "Saved", Bookmark],
];

function age(stamp, now) {
  const mins = Math.max(1, Math.floor((now - stamp) / 60));
  if (mins < 60) return mins + "m";
  if (mins < 1440) return Math.floor(mins / 60) + "h";
  return Math.floor(mins / 1440) + "d";
}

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

function Story({ row, now, change, busy, daily, index }) {
  const { item, vote, saved, why } = row;
  const Icon = icons[item.topic] || Layers;
  const discussion = "https://news.ycombinator.com/item?id=" + item.id;
  const href = getSafeHttpsUrl(item.url) || discussion;
  const host = new URL(href).hostname.replace(/^www\./, "");
  const actions = [
    [ThumbsUp, "More like this", vote === 1, "vote", vote === 1 ? 0 : 1],
    [ThumbsDown, "Less like this", vote === -1, "vote", vote === -1 ? 0 : -1],
    [Bookmark, saved ? "Remove bookmark" : "Save project", saved, "saved", !saved],
  ];
  return (
    <article className="ar-story">
      <div className={"ar-icon ar-" + item.topic} aria-hidden="true"><Icon size={22} /></div>
      <div className="ar-copy">
        <div className="ar-meta">
          {daily && <span className="ar-number">0{index + 1}</span>}
          <b>{topics[item.topic]}</b>
          <span>·</span><span>{age(item.published, now)} ago</span>
        </div>
        <h2><a href={href} rel="noopener noreferrer" target="_blank">{item.title}&nbsp;<ArrowUpRight size={17} aria-hidden="true" /></a></h2>
        {item.summary && <p>“{item.summary}”</p>}
        <div className="ar-source">
          <span>{host}</span>
          {daily && <span className="ar-why">{why}</span>}
        </div>
      </div>
      <div className="ar-actions">
        <a href={discussion} rel="noopener noreferrer" target="_blank" className="ar-discuss"
          aria-label={item.points + " points, " + item.comments + " comments on Hacker News"}>
          <ArrowBigUp size={16} /> {item.points}<MessageSquare size={14} /> {item.comments}
        </a>
        <div className="ar-votes">
          {actions.map(([Glyph, label, active, type, value]) => (
            <button key={label} disabled={busy} type="button" aria-label={label + " · " + item.title}
              title={label} aria-pressed={active} onClick={() => change(type, value, item)}>
              <Glyph size={17} fill={active ? "currentColor" : "none"} />
            </button>
          ))}
        </div>
      </div>
    </article>
  );
}

function Preferences({ account, loggedIn }) {
  const { profile, change, status } = account;
  const interests = profile.interests;
  const [reset, setReset] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const count = profile.entries.filter(e => e.vote).length;
  return (
    <aside className="ar-side" aria-label="Personalisation">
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
                  onClick={async () => { if (await change("reset")) setReset(false); }}>Clear all</button>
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
          <p>We collect public Show HN launches each morning. MiniLM groups similar titles and picks short excerpts from makers when available.</p>
          <p>Your daily five balance newness, discussion, topic variety and feedback. Trending favours recent activity. Latest is chronological.</p>
          <p>Signed-in ratings tune a small ranking model in this browser. Your account stores up to 80 ratings and 60 bookmarks. Your feedback stays out of the public model.</p>
          <a className="ar-link" href="https://news.ycombinator.com/show" target="_blank" rel="noopener noreferrer">Visit Show HN ↗</a>
        </div>}
      </section>
    </aside>
  );
}

function Reader({ token, edition, status, retry }) {
  const account = useProfile(token);
  const { profile, change } = account;
  const loggedIn = !!token && account.status !== "expired";
  const busy = ["loading", "saving", "error"].includes(account.status);
  const [tab, setTab] = useState("daily");
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState("");
  const [limit, setLimit] = useState(10);
  const [undo, setUndo] = useState(null);
  const now = Math.floor(Date.now() / 1000);
  const editionTime = edition?.generated;
  const saved = profile.entries.filter(e => e.saved);
  const ranked = useMemo(() => {
    const items = tab === "saved" ? profile.entries.filter(e => e.saved) : edition?.stories || [];
    return rank(items, profile, editionTime || 0);
  }, [edition, editionTime, tab, profile]);
  const needle = query.trim().toLowerCase();
  const filtered = ranked.filter(({ item }) => (!topic || item.topic === topic)
    && (!needle || [item.title, item.summary, topics[item.topic], new URL(item.url).hostname]
      .join(" ").toLowerCase().includes(needle)));
  const searchAll = tab === "daily" && (!!topic || !!needle);
  const rows = select(filtered, searchAll ? "latest" : tab);
  const handleAction = async (type, value, item) => {
    const ok = await change(type, value, item);
    if (ok) setUndo(type === "vote" && value === -1 ? item : null);
  };
  const switchTab = next => {
    setTab(next); setTopic(""); setQuery(""); setLimit(10); setUndo(null);
  };
  const waiting = (tab !== "saved" && !edition && status === "loading")
    || (tab === "saved" && account.status === "loading");
  return (
    <div className="ar-layout">
      <section className="ar-main" aria-label="Discover projects">
        <div className="ar-tabs" role="group" aria-label="Feed">
          {tabs.map(([id, name, Icon]) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => switchTab(id)}>
              <Icon size={16} />{name}{id === "saved" && !!saved.length && <span>{saved.length}</span>}
            </button>
          ))}
        </div>
        <div className="ar-controls">
          <label className="ar-search">
            <Search size={17} />
            <input type="search" aria-label="Search projects" placeholder={tab === "saved" ? "Search saved" : "Search projects"}
              value={query} onChange={e => { setQuery(e.target.value); setLimit(10); }} />
          </label>
          <label className="ar-select">
            <select aria-label="Filter by topic" value={topic} onChange={e => { setTopic(e.target.value); setLimit(10); }}>
              <option value="">All topics</option>
              {Object.entries(topics).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
            <ChevronDown size={15} />
          </label>
        </div>
        <div className="ar-messages" role="status">
          {searchAll && <p>Searching the full edition · {rows.length} results</p>}
          {status === "offline" && tab !== "saved" && <p>
            {edition ? "Showing the last available edition." : "Couldn’t load the latest edition."}
            <button type="button" onClick={retry}>Retry</button></p>}
          {account.status === "loading" && <p>Syncing your preferences…</p>}
          {account.status === "error" && <p>Couldn’t sync your account. <button type="button" onClick={account.retry}>Retry sync</button></p>}
          {account.status === "expired" && <p>Session expired. <button type="button" onClick={openLogin}>Sign in again</button></p>}
          {account.notice && <p>{account.notice}</p>}
          {undo && <p>We’ll show fewer similar projects.
            <button type="button" disabled={busy} onClick={() => handleAction("vote", 0, undo)}>Undo</button>
            <button type="button" aria-label="Dismiss" onClick={() => setUndo(null)}><X size={14} /></button></p>}
        </div>
        {rows.slice(0, limit).map((row, i) => <Story key={row.item.id} row={row} now={now} busy={busy}
          daily={tab === "daily" && !searchAll} index={i} change={handleAction} />)}
        {!rows.length && <div className="ar-empty">
          {waiting ? "Finding projects…" : tab === "saved" && !loggedIn ?
            <button type="button" className="ar-link" onClick={openLogin}>Sign in to view your bookmarks</button> :
            query || topic ? <>No matches. <button type="button" className="ar-link" onClick={() => switchTab(tab)}>Clear filters</button></> :
            tab === "saved" ? "Projects you bookmark will appear here." :
            edition ? "No more daily picks. Check Latest for all projects." : "This edition is unavailable."}
        </div>}
        {limit < rows.length && <button type="button" className="ar-more" onClick={() => setLimit(l => l + 10)}>Show more <ChevronDown size={16} /></button>}
        {tab === "daily" && !searchAll && !!edition &&
          <button type="button" className="ar-more" onClick={() => switchTab("latest")}>Explore all {edition.stories.length} projects <ArrowUpRight size={16} /></button>}
      </section>
      <Preferences account={account} loggedIn={loggedIn} />
    </div>
  );
}

export default function AmiRadar() {
  const { isAuthenticated } = useVerifiedAuth();
  const token = isAuthenticated ? localStorage.getItem("token") : null;
  const feed = useEdition();
  const date = feed.edition && new Date(feed.edition.generated * 1000);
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
          </div>
          <button type="button" title="Check for a new edition" aria-label="Refresh edition" disabled={feed.status === "loading"} onClick={feed.retry}>
            <RefreshCw size={16} />
          </button>
        </header>
        <Reader key={token || "guest"} token={token} {...feed} />
      </div>
    </div>
  );
}
