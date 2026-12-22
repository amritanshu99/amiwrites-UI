import { useCallback, useEffect, useRef, useState } from "react";
import { apiUrl } from "../../config/api";
import { editionDue, empty, newerEdition, readEdition, validProfile } from "./ranking";

const FEED_URL = "https://raw.githubusercontent.com/amritanshu99/amiwrites-backend-app/radar-data/feed.json";
const CACHE = "amiradar:public:v1";

function readCache() {
  try {
    return readEdition(JSON.parse(localStorage.getItem(CACHE)));
  } catch { return null; }
}

export function useEdition() {
  const [edition, setEdition] = useState(readCache);
  const [status, setStatus] = useState("loading");
  const [attempt, setAttempt] = useState(0);
  const lastCheck = useRef(0);
  const retry = useCallback(() => setAttempt(a => a + 1), []);

  useEffect(() => {
    const resume = () => {
      if (!document.hidden && Date.now() - lastCheck.current >= 15 * 60 * 1000) retry();
    };
    // An open tab can cross the morning release without a visibility change.
    const timer = setInterval(() => {
      if (status === "offline" || editionDue(edition?.generated || 0, Date.now() / 1000)) resume();
    }, 15 * 60 * 1000);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", retry);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", retry);
    };
  }, [retry, edition?.generated, status]);

  useEffect(() => {
    const controller = new AbortController();
    const bundled = new AbortController();
    let active = true;
    lastCheck.current = Date.now();
    const timeout = setTimeout(() => controller.abort(), 12000);
    const get = async (url, signal) => {
      const response = await fetch(url, {
        signal, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-cache",
      });
      if (!response.ok) throw new Error();
      const data = readEdition(await response.json());
      if (!data) throw new Error();
      return data;
    };
    setStatus("loading");
    const update = data => {
      if (active) setEdition(old => newerEdition(old, data));
    };
    // Avoid flashing the bundled edition before the current stories arrive.
    let bundleTimeout;
    const fallback = () => {
      if (active && !bundleTimeout) {
        const cached = readCache();
        if (cached) { update(cached); return; }
        bundleTimeout = setTimeout(() => bundled.abort(), 8000);
        get("/amiradar.json", bundled.signal).then(update).catch(() => {})
          .finally(() => clearTimeout(bundleTimeout));
      }
    };
    const timer = setTimeout(fallback, 1500);
    get(FEED_URL, controller.signal).then(data => {
      if (!active) return;
      const best = newerEdition(readCache(), data);
      update(best);
      setStatus("ready");
      try {
        if (best === data) localStorage.setItem(CACHE, JSON.stringify(data));
      } catch { /* Browsing works without local storage. */ }
    }).catch(() => {
      if (active) {
        fallback();
        setStatus("offline");
      }
    }).finally(() => { clearTimeout(timer); clearTimeout(timeout); });
    return () => {
      active = false;
      controller.abort();
      bundled.abort();
      clearTimeout(timer);
      clearTimeout(timeout);
      clearTimeout(bundleTimeout);
    };
  }, [attempt]);
  return { edition, status, retry };
}

export const openLogin = () => window.dispatchEvent(new Event("open-login-modal"));

export function useProfile(token) {
  const [profile, setProfile] = useState(empty);
  const [status, setStatus] = useState(token ? "loading" : "guest");
  const [notice, setNotice] = useState("");
  const [unconfirmed, setUnconfirmed] = useState(null);
  const pending = useRef(null);

  const sync = useCallback(async change => {
    if (!token) { openLogin(); return false; }
    if (pending.current) return false;
    const ctrl = new AbortController();
    pending.current = ctrl;
    const timeout = setTimeout(() => ctrl.abort(), 80000);
    const current = () => pending.current === ctrl && localStorage.getItem("token") === token;
    setStatus(change ? "saving" : "loading");
    setNotice("");
    try {
      const response = await fetch(apiUrl("/api/radar/me"), {
        method: change ? "PATCH" : "GET",
        headers: { Authorization: "Bearer " + token, ...(change && { "Content-Type": "application/json" }) },
        signal: ctrl.signal, cache: "no-store", body: change ? JSON.stringify(change) : undefined,
      });
      if (!current()) return false;
      if (response.status === 401) {
        setProfile(empty);
        setUnconfirmed(null);
        setStatus("expired");
        return false;
      }
      if (change && response.status === 422) {
        setNotice("You can save up to 60 projects. Remove a bookmark to make room.");
        setStatus("ready");
        return false;
      }
      if (!response.ok && response.status !== 409) throw new Error();
      const data = await response.json();
      if (!current()) return false;
      if (!validProfile(data)) throw new Error("Invalid profile");
      setProfile(data);
      setUnconfirmed(null);
      setStatus("ready");
      if (response.status === 409) {
        setNotice("Your preferences changed on another device. We refreshed them. Please try again.");
        return false;
      }
      return data;
    } catch {
      if (current()) {
        if (change?.item) setUnconfirmed(change);
        setStatus("error");
      }
      return false;
    } finally {
      clearTimeout(timeout);
      if (pending.current === ctrl) pending.current = null;
    }
  }, [token]);

  useEffect(() => {
    if (token) sync();
    return () => { pending.current?.abort(); pending.current = null; };
  }, [token, sync]);

  const change = (type, value, item) => {
    if (!token || status === "expired") { openLogin(); return Promise.resolve(false); }
    if (status !== "ready") return Promise.resolve(false);
    return sync({ type, value, item, version: profile.version });
  };
  return { profile, status, notice, unconfirmed, change, retry: () => sync(), dismiss: () => setNotice("") };
}
