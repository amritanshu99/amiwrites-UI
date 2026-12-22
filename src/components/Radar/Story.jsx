import { useMemo, useState } from "react";
import {
  ArrowBigUp, ArrowUpRight, Atom, Bookmark, ChevronDown, CircuitBoard, Code2, Cpu,
  Database, Globe2, Layers, MessageSquare, Network, Palette, ThumbsDown, ThumbsUp, Timer,
} from "lucide-react";
import { getSafeHttpsUrl } from "../../utils/safeUrl";
import { relatedTo, topics } from "./ranking";

const icons = {
  ai: Cpu, dev: Code2, data: Database, web: Globe2, science: Atom, hardware: CircuitBoard,
  productivity: Timer, creative: Palette, other: Layers,
};

function age(stamp, now) {
  const mins = Math.max(1, Math.floor((now - stamp) / 60));
  if (mins < 60) return mins + "m";
  if (mins < 1440) return Math.floor(mins / 60) + "h";
  return Math.floor(mins / 1440) + "d";
}

function BookmarkButton({ row, busy, change }) {
  const label = row.saved ? "Remove bookmark" : "Save project";
  return (
    <button disabled={busy} type="button" aria-label={label + " · " + row.item.title}
      title={label} aria-pressed={row.saved} onClick={() => change("saved", !row.saved, row.item)}>
      <Bookmark size={17} fill={row.saved ? "currentColor" : "none"} />
    </button>
  );
}

function Related({ matches, busy, change, weekly }) {
  return (
    <div className="ar-related" role="region" aria-label="Similar projects">
      <p>{weekly ? "From the past 7 days" : "From this edition"}</p>
      <ul>
        {matches.map(({ row, reason }) => (
          <li key={row.item.id}>
            <div>
              <a href={getSafeHttpsUrl(row.item.url)} rel="noopener noreferrer" target="_blank">
                {row.item.title} <ArrowUpRight size={14} aria-hidden="true" />
              </a>
              <span>{reason}</span>
            </div>
            <div className="ar-votes"><BookmarkButton {...{ row, busy, change }} /></div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Story({ row, candidates, now, change, busy, daily, index, weekly }) {
  const { item, vote, why } = row;
  const [open, setOpen] = useState(false);
  const matches = useMemo(() => relatedTo(row, candidates), [row, candidates]);
  const Icon = icons[item.topic] || Layers;
  const discussion = "https://news.ycombinator.com/item?id=" + item.id;
  const href = getSafeHttpsUrl(item.url) || discussion;
  const host = new URL(href).hostname.replace(/^www\./, "");
  const actions = [[ThumbsUp, "More like this", 1], [ThumbsDown, "Less like this", -1]];
  return (
    <article className="ar-story">
      <div className={"ar-icon ar-" + item.topic} aria-hidden="true"><Icon size={22} /></div>
      <div className="ar-copy">
        <div className="ar-meta">
          {daily && <span className="ar-number">0{index + 1}</span>}
          <b>{topics[item.topic]}</b>
          <span>·</span><time dateTime={new Date(item.published * 1000).toISOString()}
            title={new Date(item.published * 1000).toLocaleString()}>{age(item.published, now)} ago</time>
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
          title="Read the Hacker News discussion" aria-label={item.points + " points, " + item.comments + " comments on Hacker News"}>
          <ArrowBigUp size={16} /> {item.points}<MessageSquare size={14} /> {item.comments}
        </a>
        {!!matches.length && <button type="button" aria-label={"Similar projects · " + item.title}
          className="ar-similar" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Network size={14} aria-hidden="true" /> Similar <ChevronDown size={13} aria-hidden="true" />
        </button>}
        <div className="ar-votes">
          {actions.map(([Glyph, label, value]) => (
            <button key={label} disabled={busy} type="button" aria-label={label + " · " + item.title}
              title={label} aria-pressed={vote === value} onClick={() => change("vote", vote === value ? 0 : value, item)}>
              <Glyph size={17} fill={vote === value ? "currentColor" : "none"} />
            </button>
          ))}
          <BookmarkButton {...{ row, busy, change }} />
        </div>
      </div>
      {open && !!matches.length && <Related {...{ matches, busy, change, weekly }} />}
    </article>
  );
}
