// Shared by the three Social Media pages.
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api/client";

export const num = (n) => Math.round(n || 0).toLocaleString("en-IN");
export const inr = (n) => "₹" + num(n);
export const fmtTime = (t) => (t ? new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
export const fmtFull = (t) => new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
export const fmtWait = (min) => (min == null ? "—"
  : min < 60 ? `${Math.round(min)} min`
  : min < 1440 ? `${Math.floor(min / 60)} h ${Math.round(min % 60)} min`
  : `${(min / 1440).toFixed(1)} days`);

// The browser's local date and time, as <input type="date"> / "datetime-local" want them
const local = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString(); };
export const localNow = () => local().slice(0, 16);
export const localToday = () => local().slice(0, 10);

export const STATUS_CHIP = { Open: "r", Replied: "b", Booked: "g", Closed: "", Spam: "" };

const EMPTY = { platforms: [], channels: [], sentiments: [], statuses: [], categories: [] };
export function useSocialOptions() {
  const [opts, setOpts] = useState(EMPTY);
  useEffect(() => {
    let on = true;
    api.get("/social/options").then((o) => on && setOpts(o)).catch(() => {});
    return () => { on = false; };
  }, []);
  return opts;
}

export function useDebounced(v, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

export const queryOf = (params) => new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "" && v != null)).toString();

// A filtered list with "Load more". An answer that arrives after the filters changed is dropped.
export function useList(path, params) {
  const [state, setState] = useState({ items: [], total: 0, page: 1, hasMore: false, loading: true, error: "", post: null });
  const turn = useRef(0);
  const key = queryOf(params);
  const load = useCallback(async (page = 1) => {
    const mine = ++turn.current;
    setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      const r = await api.get(`${path}?${key}${key ? "&" : ""}page=${page}&limit=50`);
      if (mine !== turn.current) return;
      setState((s) => ({ items: page > 1 ? [...s.items, ...r.items] : r.items, total: r.total, page: r.page, hasMore: r.hasMore, loading: false, error: "", post: r.post || null }));
    } catch (e) {
      if (mine === turn.current) setState((s) => ({ ...s, loading: false, error: e.message || "Could not load" }));
    }
  }, [path, key]);
  useEffect(() => { load(1); return () => { turn.current += 1; }; }, [load]);
  return { ...state, reload: () => load(1), more: () => load(state.page + 1) };
}
