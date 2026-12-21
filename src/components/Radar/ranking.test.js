import { empty, personalize, rank, select, unpack, validFeed, validStory } from "./ranking";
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
