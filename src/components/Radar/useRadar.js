import { useCallback, useEffect, useRef, useState } from "react";
import { apiUrl } from "../../config/api";
import { empty, validFeed, validProfile } from "./ranking";

const FEED_URL = "https://raw.githubusercontent.com/amritanshu99/amiwrites-backend-app/radar-data/feed.json";
const CACHE = "amiradar:public:v1";

function readCache() {
  try {
    const edition = JSON.parse(localStorage.getItem(CACHE));
    return validFeed(edition) ? edition : null;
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
      if (!document.hidden && Date.now() - lastCheck.current > 15 * 60 * 1000) retry();
    };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", retry);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", retry);
    };
  }, [retry]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    lastCheck.current = Date.now();
    const timeout = setTimeout(() => controller.abort(), 12000);
    const get = async url => {
      const response = await fetch(url, {
        signal: controller.signal, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-cache",
      });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!validFeed(data)) throw new Error();
      return data;
    };
    setStatus("loading");
    const update = data => {
      if (active) setEdition(old => (!old || data.generated > old.generated || (data.generated === old.generated && data.stories.length > old.stories.length)) ? data : old);
    };
    // Avoid flashing the bundled edition before the current stories arrive.
    let startedFallback = false;
    const fallback = () => {
      if (active && !startedFallback && !readCache()) {
        startedFallback = true;
        get("/amiradar.json").then(update).catch(() => {});
      }
    };
    const timer = setTimeout(fallback, 1500);
    get(FEED_URL).then(data => {
      if (!active) return;
      clearTimeout(timer);
      update(data);
      setStatus("ready");
      try {
        if ((readCache()?.generated || 0) <= data.generated) localStorage.setItem(CACHE, JSON.stringify(data));
      } catch { /* Browsing works without local storage. */ }
    }).catch(() => {
      if (active) {
        fallback();
        setStatus("offline");
      }
    });
    return () => { active = false; controller.abort(); clearTimeout(timer); clearTimeout(timeout); };
  }, [attempt]);
  return { edition, status, retry };
}

export const openLogin = () => window.dispatchEvent(new Event("open-login-modal"));

export function useProfile(token) {
  const [profile, setProfile] = useState(empty);
  const [status, setStatus] = useState(token ? "loading" : "guest");
  const [notice, setNotice] = useState("");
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
        setStatus("expired");
        return false;
      }
      if (response.status === 422) {
        setNotice("You can save up to 60 projects. Remove a bookmark to make room.");
        setStatus("ready");
        return false;
      }
      if (!response.ok && response.status !== 409) throw new Error();
      const data = await response.json();
      if (!current()) return false;
      if (!validProfile(data)) throw new Error("Invalid profile");
      setProfile(data);
      setStatus("ready");
      if (response.status === 409) {
        setNotice("Your preferences changed on another device. We refreshed them. Please try again.");
        return false;
      }
      return true;
    } catch {
      if (current()) setStatus("error");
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
  return { profile, status, notice, change, retry: () => sync() };
}
