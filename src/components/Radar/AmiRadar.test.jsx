import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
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
  await waitFor(() => expect(screen.getByText(/last available edition/)).toBeInTheDocument());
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
