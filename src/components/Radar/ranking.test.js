import { editionDue, newerEdition, readEdition, empty, relatedTo, searchRows, validProfile, personalize, rank, select, unpack, validFeed, validStory } from "./ranking";
import head from "./head.json";

function story(n) {
  const vec = new Uint8Array(384);
  vec[n] = 127;
  return {
    id: String(100 + n), title: "Project " + n, published: 100 + n,
    topic: n < 3 ? "ai" : "science", url: "https://example.org/" + n,
    summary: "", points: n, comments: 2, embedding: btoa(String.fromCharCode(...vec)),
  };
}
const stories = Array.from({ length: 7 }, (_, n) => story(n));
test("only complete, safe editions enter the public cache", () => {
  const feed = { version: 1, generated: 100, stories };
  expect(validFeed(feed)).toBe(true);
  expect(validFeed({ ...feed, stories: [...stories, stories[0]] })).toBe(false);
  expect(validFeed({ ...feed, stories: stories.slice(0, 3) })).toBe(false);
  // eslint-disable-next-line no-script-url -- exercising the unsafe URL rejection path
  expect(validStory({ ...story(1), url: "javascript:alert(1)" })).toBeFalsy();
  expect(validStory({ ...story(1), embedding: "!" })).toBeFalsy();
});

test("a positive rating moves the head towards that project and a negative away", () => {
  const baseline = personalize([]);
  const pos = personalize([{ ...story(0), vote: 1 }]);
  const neg = personalize([{ ...story(0), vote: -1 }]);
  expect(unpack(story(0).embedding)[0]).toBeCloseTo(1);
  expect(pos[0]).toBeGreaterThan(baseline[0]);
  expect(neg[0]).toBeLessThan(baseline[0]);
  expect(pos[1]).toBe(baseline[1]);
  expect(personalize([])[0]).toBe(baseline[0]);
  expect(head.weights.length).toBe(384);
});

test("daily avoids disliked launches while latest and saved keep them available", () => {
  const profile = { ...empty, entries: [{ ...story(6), saved: true, vote: -1 }] };
  const ranked = rank(stories, profile, 200);
  expect(select(ranked, "daily")).toHaveLength(5);
  expect(select(ranked, "daily").some(x => x.vote < 0)).toBe(false);
  expect(select(ranked, "latest")[0].item.id).toBe("106");
  expect(select(ranked, "saved").map(x => x.item.id)).toEqual(["106"]);
  expect(select(ranked, "trending")[0].item.points).toBe(6);
});

test("topic selections affect daily rank without changing the public order", () => {
  const regular = rank(stories, empty, 200);
  const tuned = rank(stories, { ...empty, interests: ["ai"] }, 200);
  expect(tuned[0].score).toBeGreaterThan(regular[0].score);
  expect(tuned[0].heat).toBe(regular[0].heat);
  expect(tuned[4].score).toBe(regular[4].score);
});

test("short technical searches use complete words and accents do not matter", () => {
  const rows = rank([
    { ...story(0), title: "Training agents in C++", summary: "A résumé parser" },
    { ...story(1), title: "Mailbox", topic: "productivity", summary: "They said to try it" },
    { ...story(2), title: "A C# web server", topic: "dev" },
  ], empty, 200);
  const ids = (query, topic) => searchRows(rows, query, topic).map(x => x.item.id);
  expect(ids("AI")).toEqual(["100"]);
  expect(ids("ai agent")).toEqual(["100"]);
  expect(ids("AGENTS machine learning")).toEqual(["100"]);
  expect(ids("résume C++")).toEqual(["100"]);
  expect(ids("C#")).toEqual(["102"]);
  expect(ids("example.org", "productivity")).toEqual(["101"]);
  expect(ids("AI", "dev")).toEqual([]);
});

test("similarity ignores self, duplicates, dislikes and unrelated projects", () => {
  const similar = n => ({ ...story(n), embedding: story(0).embedding });
  const data = [story(0), similar(1), similar(2), story(3), { ...similar(4), url: story(0).url }];
  const rows = rank(data, { ...empty, entries: [{ ...story(1), vote: -1 }] }, 200);
  const matches = relatedTo(rows[0], rows);
  expect(matches.map(m => m.row.item.id)).toEqual(["102"]);
  expect(relatedTo(rows[3], rows)).toHaveLength(0);
});

test("recommendations are bounded and common terms alone are insufficient", () => {
  const rows = rank(stories.map((s, i) => ({
    ...s, title: "Open source tool " + i, embedding: story(0).embedding,
  })), empty, 200);
  expect(relatedTo(rows[0], rows)).toHaveLength(3);
  expect(relatedTo(rows[0], rows)[0].reason).toBe("Also in AI & ML");
});

test("invalid profiles or unsupported saved items cannot reach the renderer", () => {
  const entry = { ...story(0), saved: true, vote: 0 };
  expect(validProfile(empty)).toBe(true);
  expect(validProfile({ ...empty, entries: [entry] })).toBe(true);
  for (const bad of [null, [], { ...empty, interests: ["constructor"] }, { ...empty, version: -1 },
    ...[{ vote: 2 }, { saved: 1 }, { url: "http://a" }, { embedding: "!" }, { published: 0 }]
      .map(fields => ({ ...empty, entries: [{ ...entry, ...fields }] }))]) {
    expect(validProfile(bad)).toBeFalsy();
  }
});

test("the release boundary and delay warning use UTC even across midnight", () => {
  const slot = Date.UTC(2026, 11, 22, 1, 30) / 1000;
  const yesterday = slot - 86400;
  expect(editionDue(yesterday, slot - 1)).toBe(false);
  expect(editionDue(yesterday, slot)).toBe(true);
  expect(editionDue(yesterday, slot + 5399, 5400)).toBe(false);
  expect(editionDue(yesterday, slot + 5400, 5400)).toBe(true);
  expect(editionDue(slot, slot + 86400 - 1)).toBe(false);
});

test("only safe public fields survive, and earlier projects cannot replace the current version", () => {
  const generated = 604900;
  const prior = { ...story(80), published: 100, saved: true, vote: -1, private: "discard" };
  const result = readEdition({
    version: 1, generated, entries: [prior],
    stories: [{ ...story(0), saved: true }, null, ...stories.slice(1)],
    archive: [null, { ...story(1), title: "Old version" }, prior, prior,
      { ...story(89), published: 99 }, { ...story(90), published: generated + 301 },
      { ...story(91), url: "http://insecure.org" }, { ...story(92), topic: "unknown" }],
  });
  expect(result.stories).toEqual(stories);
  expect(result.archive).toEqual([{ ...story(80), published: 100 }]);
  for (const field of ["entries", "saved", "vote", "private"]) expect(JSON.stringify(result)).not.toContain(field);
});

test("missing legacy archives remain usable while extensively damaged editions fail closed", () => {
  const original = { version: 1, generated: 300, stories };
  expect(readEdition(original).archive).toEqual([]);
  expect(readEdition({ ...original, archive: {} }).archive).toEqual([]);
  expect(readEdition({ ...original, stories: [...stories, null] }).stories).toEqual(stories);
  for (const input of [null, { ...original, generated: Date.now() }, { ...original, version: 2 },
    { ...original, stories: Array(101).fill(story(1)) }, { ...original, stories: [...stories, {}, {}, {}] },
    { ...original, stories: [...stories.slice(0, 4), story(3)] }]) expect(readEdition(input)).toBeNull();
});

test("slow, stale or truncated responses cannot roll back a better cached edition", () => {
  const full = { version: 1, generated: 300, stories, archive: [story(8)] };
  expect(newerEdition(null, full)).toBe(full);
  for (const partial of [{ ...full, archive: [] }, { ...full, stories: stories.slice(0, 5) }, { ...full, generated: 200 }]) {
    expect(newerEdition(full, partial)).toBe(full);
    expect(newerEdition(partial, full)).toBe(full);
  }
  const fresh = { ...full, generated: 400, archive: [] };
  expect(newerEdition(full, fresh)).toBe(fresh);
});
