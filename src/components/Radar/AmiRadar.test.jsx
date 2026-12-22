import React from "react";
import { act, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import AmiRadar from "./AmiRadar";
import { useVerifiedAuth } from "../../hooks/useVerifiedAuth";

jest.mock("../../hooks/useVerifiedAuth", () => ({ useVerifiedAuth: jest.fn() }));
const initialFetch = global.fetch;
const feed = {
  version: 1, generated: 5000, stories: Array.from({ length: 7 }, (_, i) => ({
    id: String(i + 1), title: "Demo " + i, url: "https://example.org/" + i, summary: "An excerpt",
    published: 1000 + i, comments: 3, points: 4, topic: i ? "web" : "ai", embedding: "A".repeat(512),
  })),
};
const response = (data, status = 200) => ({ ok: status === 200, status, json: async () => data });
const profile = { version: 1, interests: ["web"], entries: [{ ...feed.stories[2], saved: true, vote: 1 }] };

beforeEach(() => {
  localStorage.clear();
  useVerifiedAuth.mockReturnValue({ isAuthenticated: false });
  global.fetch = jest.fn(async url => response(url.endsWith("/me") ? profile : feed));
});
afterEach(() => { global.fetch = initialFetch; localStorage.clear(); });

test("a visitor can read and search before sign-in and cannot send feedback", async () => {
  const login = jest.fn();
  window.addEventListener("open-login-modal", login);
  render(<AmiRadar />);
  expect(await screen.findAllByRole("article")).toHaveLength(5);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Demo 6" } });
  expect(screen.getAllByRole("article")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: /Save project/ }));
  expect(login).toHaveBeenCalledTimes(1);
  expect(global.fetch.mock.calls.some(([url]) => url.endsWith("/me"))).toBe(false);
  window.removeEventListener("open-login-modal", login);
});

test("signed-in saves are private and disappear on account change", async () => {
  localStorage.setItem("token", "local-fixture");
  useVerifiedAuth.mockReturnValue({ isAuthenticated: true });
  const { rerender } = render(<AmiRadar />);
  await screen.findByText("Learning from 1 rating");
  fireEvent.click(screen.getByRole("button", { name: /Saved/ }));
  expect(screen.getAllByRole("article")).toHaveLength(1);
  const accountFetch = global.fetch.mock.calls.find(([url]) => url.endsWith("/me"));
  expect(accountFetch[1].headers.Authorization).toBe("Bearer local-fixture");
  expect(localStorage.getItem("amiradar:public:v1")).not.toContain('"saved"');
  localStorage.removeItem("token");
  useVerifiedAuth.mockReturnValue({ isAuthenticated: false });
  rerender(<AmiRadar />);
  expect(screen.queryByText("Learning from 1 rating")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Saved/ }));
  expect(screen.getByText("Sign in to view your bookmarks")).toBeInTheDocument();
});

test("a network outage uses the last good edition", async () => {
  localStorage.setItem("amiradar:public:v1", JSON.stringify(feed));
  global.fetch = jest.fn().mockRejectedValue(new Error("offline"));
  render(<AmiRadar />);
  expect(await screen.findByText(/last available edition/)).toBeInTheDocument();
  expect(screen.getAllByRole("article")).toHaveLength(5);
});

test("a stale write returns the latest profile and warns without overwriting it", async () => {
  useVerifiedAuth.mockReturnValue({ isAuthenticated: true });
  localStorage.setItem("token", "local-fixture");
  global.fetch = jest.fn(async (url, opts) => {
    if (!url.endsWith("/me")) return response(feed);
    return opts.method === "PATCH" ? response({ ...profile, version: 2, interests: ["ai"] }, 409) : response(profile);
  });
  render(<AmiRadar />);
  await screen.findByText("Learning from 1 rating");
  fireEvent.click(screen.getByRole("button", { name: "Data" }));
  await screen.findByText(/another device/);
  expect(screen.getByRole("button", { name: "AI & ML" })).toHaveAttribute("aria-pressed", "true");
  expect(global.fetch.mock.calls.filter(([, opts]) => opts.method === "PATCH")).toHaveLength(1);
});

function signIn() {
  localStorage.setItem("token", "test-session");
  useVerifiedAuth.mockReturnValue({ isAuthenticated: true });
}
function writes() {
  return global.fetch.mock.calls.filter(([, opts]) => opts.method === "PATCH").map(([, opts]) => JSON.parse(opts.body));
}
const button = name => screen.getByRole("button", { name });

test("sign-in keeps the selected project and search, then asks before saving", async () => {
  const { rerender } = render(<AmiRadar />);
  await screen.findAllByRole("article");
  fireEvent.click(button("Latest"));
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Demo 4" } });
  fireEvent.click(button(/Save project/));
  signIn();
  rerender(<AmiRadar />);
  const confirm = await screen.findByRole("button", { name: "Save" });
  expect(button("Latest")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("searchbox")).toHaveValue("Demo 4");
  expect(writes()).toHaveLength(0);
  fireEvent.click(confirm);
  await screen.findByText("Project saved");
  expect(writes()).toEqual([{ type: "saved", value: true, item: feed.stories[4], version: 1 }]);
});

test("a dismissed guest action never writes to an account or persists after logout", async () => {
  const { rerender } = render(<AmiRadar />);
  await screen.findAllByRole("article");
  fireEvent.click(screen.getAllByRole("button", { name: /More like this/ })[0]);
  signIn();
  rerender(<AmiRadar />);
  fireEvent.click(await screen.findByRole("button", { name: "Dismiss" }));
  fireEvent.click(button(/Saved/));
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "private words" } });
  localStorage.removeItem("token");
  useVerifiedAuth.mockReturnValue({ isAuthenticated: false });
  rerender(<AmiRadar />);
  expect(button("Daily five")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("searchbox")).toHaveValue("");
  expect(writes()).toHaveLength(0);
});

test("saved and rating history are independently searchable, including old editions", async () => {
  signIn();
  const old = { ...feed.stories[0], id: "800", title: "Earlier launch", saved: false, vote: -1 };
  global.fetch = jest.fn(async url => response(url.endsWith("/me")
    ? { ...profile, entries: [...profile.entries, old] } : feed));
  render(<AmiRadar />);
  await screen.findByText("Learning from 2 ratings");
  fireEvent.click(button(/Saved/));
  expect(screen.getAllByRole("article")).toHaveLength(1);
  fireEvent.click(button(/Liked/));
  expect(screen.getByRole("link", { name: /Demo 2/ })).toBeInTheDocument();
  fireEvent.click(button(/Disliked/));
  expect(screen.getByRole("link", { name: /Earlier launch/ })).toBeInTheDocument();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "nothing" } });
  fireEvent.click(button("Clear filters"));
  expect(button(/Disliked/)).toHaveAttribute("aria-pressed", "true");
  expect(screen.getAllByRole("article")).toHaveLength(1);
});

test("undo restores the prior rating, including a direct change from positive to negative", async () => {
  signIn();
  global.fetch = jest.fn(async (url, opts) => {
    if (!url.endsWith("/me")) return response(feed);
    const patch = opts.body && JSON.parse(opts.body);
    return response(patch ? { ...profile, version: patch.version + 1,
      entries: [{ ...profile.entries[0], vote: patch.value }] } : profile);
  });
  render(<AmiRadar />);
  await screen.findByText("Learning from 1 rating");
  fireEvent.click(button(/Saved/));
  fireEvent.click(button(/Less like this/));
  fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
  await waitFor(() => expect(button(/More like this/)).toHaveAttribute("aria-pressed", "true"));
  expect(writes().map(p => [p.value, p.version])).toEqual([[-1, 1], [1, 2]]);
});

test("a guest can find related projects without sending any account data", async () => {
  const vector = btoa(String.fromCharCode(127) + String.fromCharCode(0).repeat(383));
  const full = { ...feed, stories: feed.stories.map(s => ({ ...s, embedding: vector })) };
  global.fetch = jest.fn(async () => response(full));
  render(<AmiRadar />);
  await screen.findAllByRole("article");
  const related = screen.getAllByRole("button", { name: /Similar projects/ })[0];
  fireEvent.click(related);
  expect(within(screen.getByRole("region", { name: "Similar projects" })).getAllByRole("listitem")).toHaveLength(3);
  expect(related).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(related);
  expect(screen.queryByRole("region", { name: "Similar projects" })).toBeNull();
  expect(global.fetch.mock.calls.every(([url]) => !url.endsWith("/me"))).toBe(true);
});

test("malformed account data offers a retry without hiding public projects", async () => {
  signIn();
  let bad = true;
  global.fetch = jest.fn(async url => response(url.endsWith("/me") ? (bad ? { entries: [{}] } : profile) : feed));
  render(<AmiRadar />);
  const retry = await screen.findByRole("button", { name: "Retry sync" });
  expect(screen.getAllByRole("article")).toHaveLength(5);
  bad = false;
  fireEvent.click(retry);
  await screen.findByText("Learning from 1 rating");
});

test("an expired session clears the library and disables further writes", async () => {
  signIn();
  global.fetch = jest.fn(async (url, opts) => opts.method === "PATCH" ? response({}, 401)
    : response(url.endsWith("/me") ? profile : feed));
  render(<AmiRadar />);
  await screen.findByText("Learning from 1 rating");
  fireEvent.click(button(/Saved/));
  fireEvent.click(button(/Remove bookmark/));
  await screen.findByText("Sign in again");
  expect(screen.queryAllByRole("article")).toHaveLength(0);
  expect(screen.queryByText("Learning from 1 rating")).toBeNull();
  expect(writes()).toHaveLength(1);
});

test("a broken edition keeps the newest good cache until connectivity recovers", async () => {
  localStorage.setItem("amiradar:public:v1", JSON.stringify(feed));
  global.fetch = jest.fn().mockResolvedValueOnce(response({ ...feed, stories: [] }))
    .mockResolvedValue(response({ ...feed, generated: 6000 }));
  render(<AmiRadar />);
  await screen.findByText(/last available edition/);
  expect(JSON.parse(localStorage.getItem("amiradar:public:v1")).generated).toBe(5000);
  fireEvent(window, new Event("online"));
  await waitFor(() => expect(JSON.parse(localStorage.getItem("amiradar:public:v1")).generated).toBe(6000));
  expect(screen.queryByText(/last available edition/)).toBeNull();
});

const earlier = { ...feed.stories[0], id: "888", title: "Cobalt search", url: "https://example.com/cobalt", published: 800 };
const fullWeek = { ...feed, archive: [earlier, feed.stories[0]] };

test("a guest can expand a search across editions and keep filters when changing order", async () => {
  global.fetch = jest.fn(async () => response(fullWeek));
  render(<AmiRadar />);
  await screen.findAllByRole("article");
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "cobalt" } });
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "ai" } });
  expect(screen.queryAllByRole("article")).toHaveLength(0);
  fireEvent.click(button(/Past 7 days 8/));
  expect(button("Latest")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("link", { name: /Cobalt/ })).toBeInTheDocument();
  fireEvent.click(button("Trending"));
  expect(screen.getByRole("searchbox")).toHaveValue("cobalt");
  expect(screen.getByRole("combobox")).toHaveValue("ai");
  expect(button(/Past 7 days/)).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(button("Clear filters"));
  expect(screen.getAllByRole("article")).toHaveLength(8);
  fireEvent.click(button(/This edition/));
  expect(screen.getAllByRole("article")).toHaveLength(7);
  fireEvent.click(button("Daily five"));
  expect(screen.getAllByRole("article")).toHaveLength(5);
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

test("signing in from the weekly archive preserves the search and requires confirmation", async () => {
  global.fetch = jest.fn(async url => response(url.endsWith("/me") ? profile : fullWeek));
  const { rerender } = render(<AmiRadar />);
  fireEvent.click(await screen.findByRole("button", { name: /Past 7 days/ }));
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "cobalt" } });
  fireEvent.click(button(/Save project/));
  signIn();
  rerender(<AmiRadar />);
  const confirm = await screen.findByRole("button", { name: "Save" });
  expect(button(/Past 7 days/)).toHaveAttribute("aria-pressed", "true");
  expect(writes()).toHaveLength(0);
  fireEvent.click(confirm);
  await screen.findByText("Project saved");
  expect(writes()).toEqual([{ type: "saved", value: true, item: earlier, version: 1 }]);
  expect(JSON.parse(localStorage.getItem("amiradar:public:v1")).archive).toEqual([earlier]);
});

test("Hide rated excludes both kinds of ratings without removing any saved projects", async () => {
  signIn();
  const rated = { ...profile, entries: [...profile.entries, { ...earlier, saved: true, vote: -1 }] };
  global.fetch = jest.fn(async url => response(url.endsWith("/me") ? rated : fullWeek));
  render(<AmiRadar />);
  await screen.findByText("Learning from 2 ratings");
  fireEvent.click(button(/Past 7 days/));
  fireEvent.click(screen.getByRole("checkbox", { name: "Hide rated" }));
  expect(screen.getAllByRole("article")).toHaveLength(6);
  expect(screen.queryByText(/Cobalt/)).toBeNull();
  fireEvent.click(button("Trending"));
  expect(screen.getByRole("checkbox")).toBeChecked();
  fireEvent.click(button(/Saved/));
  expect(screen.getAllByRole("article")).toHaveLength(2);
  fireEvent.click(button("Latest"));
  expect(screen.getByRole("checkbox")).not.toBeChecked();
});

test.each([true, false])("a lost response is reconciled with a read before retry, applied = %s", async applied => {
  signIn();
  let count = 0;
  let current = profile;
  global.fetch = jest.fn(async (url, opts) => {
    if (!url.endsWith("/me")) return response(feed);
    if (opts.method === "PATCH") {
      const { item } = JSON.parse(opts.body);
      count++;
      if (applied || count > 1) current = { ...profile, version: 2, entries: [{ ...item, saved: true, vote: 0 }] };
      if (count === 1) throw new Error("lost reply");
    }
    return response(current);
  });
  render(<AmiRadar />);
  await screen.findByText("Learning from 1 rating");
  fireEvent.click(button("Latest"));
  fireEvent.click(button(/Save project · Demo 6/));
  await screen.findByText(/Couldn’t confirm/);
  fireEvent.click(button("Retry sync"));
  await screen.findByText(applied ? "Change confirmed" : /Change wasn’t saved/);
  expect(writes()).toHaveLength(1);
  if (!applied) {
    fireEvent.click(button("Save"));
    await screen.findByText("Project saved");
  }
  expect(writes()).toHaveLength(applied ? 1 : 2);
  expect(button(/Remove bookmark · Demo 6/)).toBeInTheDocument();
});

test("a stale CDN response keeps the complete cache in storage and on screen", async () => {
  localStorage.setItem("amiradar:public:v1", JSON.stringify(fullWeek));
  global.fetch = jest.fn(async () => response(feed));
  render(<AmiRadar />);
  await screen.findByText(/next edition is delayed/);
  expect(button(/Past 7 days 8/)).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem("amiradar:public:v1")).archive[0].id).toBe(earlier.id);
});

test("a tab left open checks for a delayed edition then stops polling when current", async () => {
  jest.useFakeTimers();
  try {
    const now = Date.UTC(2026, 11, 22, 3, 30);
    jest.setSystemTime(now);
    const dated = generated => ({ ...feed, generated, stories: feed.stories.map((s, i) => ({ ...s, published: generated - i })) });
    global.fetch = jest.fn().mockResolvedValueOnce(response(dated(now / 1000 - 86400)))
      .mockResolvedValue(response(dated(now / 1000)));
    render(<AmiRadar />);
    await screen.findByText(/next edition is delayed/);
    await act(async () => { jest.advanceTimersByTime(15 * 60 * 1000); });
    expect(screen.queryByText(/next edition is delayed/)).toBeNull();
    await act(async () => { jest.advanceTimersByTime(60 * 60 * 1000); });
    expect(global.fetch).toHaveBeenCalledTimes(2);
  } finally {
    jest.useRealTimers();
  }
});
