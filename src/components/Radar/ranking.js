import head from "./head.json";
import { getSafeHttpsUrl } from "../../utils/safeUrl";

export const topics = {
  ai: "AI & ML", dev: "Developer tools", web: "Web", data: "Data",
  science: "Science", hardware: "Hardware", productivity: "Productivity",
  creative: "Creative", other: "Other",
};
export const empty = { entries: [], interests: [], version: 0 };

export function validStory(item) {
  return item && typeof item.id === "string" && /^\d{1,12}$/.test(item.id)
    && typeof item.title === "string" && item.title.length <= 320 && item.title.trim()
    && typeof item.summary === "string" && item.summary.length <= 400
    && typeof item.topic === "string" && Object.hasOwn(topics, item.topic)
    && Number.isSafeInteger(item.published) && item.published >= 1 && item.published <= 5e9
    && [item.points, item.comments].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 1e8)
    && typeof item.url === "string" && item.url.length <= 550 && getSafeHttpsUrl(item.url)?.length <= 550
    && typeof item.embedding === "string" && /^[a-zA-Z0-9+/]{512}$/.test(item.embedding);
}

export function validProfile(data) {
  return Number.isSafeInteger(data?.version) && data.version >= 0
    && Array.isArray(data.interests) && data.interests.every(t => typeof t === "string" && Object.hasOwn(topics, t))
    && Array.isArray(data.entries) && data.entries.length <= 140
    && data.entries.every(e => validStory(e) && typeof e.saved === "boolean" && [-1, 0, 1].includes(e.vote))
    && new Set(data.entries.map(e => e.id)).size === data.entries.length;
}

// Titles, domains and labels are indexed once per edition. Keep C++ and C#
// intact and match short terms as whole words ("AI" shouldn't match "mail").
function words(text) {
  return text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .match(/[\p{L}\p{N}]+(?:\+\+|#)?/gu) || [];
}

function indexStory(item) {
  const host = new URL(getSafeHttpsUrl(item.url)).hostname;
  const aliases = item.topic === "ai" ? "artificial intelligence machine learning" : "";
  return [...new Set(words([item.title, item.summary, topics[item.topic], host, aliases].join(" ")))];
}

export function searchRows(rows, query, topic) {
  const terms = words(query);
  return rows.filter(row => (!topic || row.item.topic === topic)
    && terms.every(t => row.terms.some(w => w === t || (t.length >= 3 && w.startsWith(t)))));
}

const common = new Set("a an the as and for with that from into open source your built build app simple new tool tools using how free make like this about first local without more only".split(" "));

function keywords(title) {
  return [...new Set(words(title).filter(w => w.length >= 3 && !common.has(w)))];
}

// Nearest neighbours in the selected period. A topic or distinctive title
// term can support a weaker cosine match. Avoid padding with unrelated links.
export function relatedTo(source, candidates) {
  const matches = [];
  for (const row of candidates) {
    if (row.item.id === source.item.id || row.item.url === source.item.url || row.vote < 0) continue;
    const same = source.item.topic !== "other" && source.item.topic === row.item.topic;
    const shared = source.keywords.find(w => row.keywords.includes(w));
    const similarity = dot(source.vector, row.vector);
    if (!((same && similarity >= .12) || (shared && similarity >= .18) || similarity >= .45)) continue;
    matches.push({
      row, score: similarity + (same ? .09 : 0) + (shared ? .14 : 0),
      reason: shared ? "Both mention “" + shared + "”" : same ? "Also in " + topics[row.item.topic] : "Similar title",
    });
  }
  return matches.sort((a, b) => b.score - a.score).slice(0, 3);
}

const DAY = 86400;
const RELEASE = 90 * 60; // 07:00 IST in UTC

export function editionDue(generated, now, grace = 0) {
  return generated < Math.floor((now - RELEASE - grace) / DAY) * DAY + RELEASE;
}

function validEnvelope(edition) {
  return edition?.version === 1 && Number.isSafeInteger(edition.generated) && edition.generated > 0
    && edition.generated < Date.now() / 1000 + 600
    && Array.isArray(edition.stories) && edition.stories.length >= 5 && edition.stories.length <= 100;
}

export function validFeed(edition) {
  return validEnvelope(edition) && edition.stories.every(validStory)
    && new Set(edition.stories.map(s => s.id)).size === edition.stories.length;
}

// Old bundles have no archive. Validate each public row independently and
// never let extra fields (e.g. a private vote) enter cache or a save request.
export function readEdition(data) {
  if (!validEnvelope(data)) return null;
  const { version, generated } = data;
  const seen = new Set();
  const rows = list => {
    const result = [];
    for (const item of list) {
      if (!validStory(item) || seen.has(item.id) || item.published > generated + 300
        || item.published < generated - 7 * DAY) continue;
      const { id, title, summary, url, published, points, comments, embedding, topic } = item;
      seen.add(id);
      result.push({ id, title, summary, url, published, points, comments, embedding, topic });
    }
    return result;
  };
  const stories = rows(data.stories);
  if (stories.length < 5 || stories.length < data.stories.length * .8) return null;
  const archive = Array.isArray(data.archive) ? rows(data.archive.slice(0, 360)) : [];
  return { version, generated, stories, archive };
}

export function newerEdition(old, next) {
  if (!old || old.generated !== next.generated) return !old || old.generated < next.generated ? next : old;
  if (old.stories.length !== next.stories.length) return old.stories.length < next.stories.length ? next : old;
  return old.archive.length < next.archive.length ? next : old;
}

function dot(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}
const sigmoid = z => 1 / (1 + Math.exp(-z));

export function unpack(encoded) {
  const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
  const values = new Int8Array(bytes.buffer);
  const norm = Math.sqrt(dot(values, values)) || 1;
  return Float32Array.from(values, v => v / norm);
}

// A small, private logistic head. Refitting from the public prior makes undo and
// reset exact. No account-specific weights need to be sent to the feed builder.
export function personalize(entries) {
  const w = Float32Array.from(head.weights);
  const samples = entries.filter(e => e.vote).map(e => ({ x: unpack(e.embedding), y: e.vote > 0 ? 1 : 0 }));
  if (samples.length) {
    const step = 0.85 / Math.sqrt(samples.length);
    for (let epoch = 0; epoch < 9; epoch++) {
      const grad = new Float32Array(w.length);
      for (const { x, y } of samples) {
        const residual = y - sigmoid(dot(w, x) + head.bias);
        for (let i = 0; i < w.length; i++) grad[i] += residual * x[i];
      }
      for (let i = 0; i < w.length; i++) w[i] += step * grad[i] - .06 * (w[i] - head.weights[i]);
    }
  }
  return w;
}

export function rank(stories, profile, now) {
  const weights = personalize(profile.entries);
  const feedback = new Map(profile.entries.map(e => [e.id, e]));
  const rated = profile.entries.filter(e => e.vote);
  return stories.map(item => {
    const x = unpack(item.embedding);
    const age = Math.max(0, (now - item.published) / 3600);
    const heat = Math.log1p(item.points + 2 * item.comments) / Math.pow(1 + age / 18, .8);
    const preferred = profile.interests.includes(item.topic);
    const vote = feedback.get(item.id)?.vote || 0;
    const baseline = dot(head.weights, x);
    const adjustment = dot(weights, x) - baseline;
    const prior = sigmoid(baseline + head.bias);
    const score = .42 * heat + .8 * prior + .75 / (1 + age / 18)
      + (preferred ? 1.7 : 0) + 1.8 * Math.tanh(adjustment) + vote * .6;
    const why = preferred ? "A topic you follow"
      : rated.length && adjustment > .3 ? "Matches your feedback"
      : item.comments >= 10 ? "Active discussion"
      : age < 24 ? "New in the last day" : "From Show HN";
    return { item, heat, score, vote, why, saved: !!feedback.get(item.id)?.saved,
      vector: x, terms: indexStory(item), keywords: keywords(item.title) };
  });
}

export function select(results, tab) {
  if (tab === "saved") return results.filter(x => x.saved);
  if (tab === "latest") return [...results].sort((a, b) => b.item.published - a.item.published);
  if (tab === "trending") return [...results].sort((a, b) => b.heat - a.heat);
  // Cap repeats in the daily five when there is enough variety.
  const ordered = results.filter(x => x.vote >= 0).sort((a, b) => b.score - a.score);
  const counts = new Map();
  const varied = ordered.filter(({ item }) => {
    const count = (counts.get(item.topic) || 0) + 1;
    counts.set(item.topic, count);
    return count <= 2;
  });
  return [...new Set([...varied, ...ordered])].slice(0, 5);
}
