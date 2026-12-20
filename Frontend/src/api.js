import { useState, useEffect } from "react";
const origin = (import.meta.env.VITE_API_URL || "")
  .replace(/\/+$/, "")
  .replace(/\/api$/i, "");
export const apiUrl = (path) =>
  origin + "/api" + (path.startsWith("/") ? path : "/" + path);
const key = "stg-session";
export function session(token) {
  if (token === null) sessionStorage.removeItem(key);
  if (token) sessionStorage.setItem(key, token);
  return sessionStorage.getItem(key);
}
export async function api(path, body, method = body ? "POST" : "GET") {
  const headers = {};
  const token = session();
  if (token) headers.Authorization = "Bearer " + token;
  if (body instanceof File) {
    headers["Content-Type"] = body.type;
    headers["X-Card-Consent"] = "true";
  } else if (body) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch(apiUrl(path), {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(18000),
    });
  } catch {
    throw Error(
      "Could not reach st. Gigs. Check your connection and try again.",
    );
  }
  const data = await response.json().catch(() => null);
  if (response.status === 401 && token && token === session()) {
    session(null);
    window.dispatchEvent(new Event("signedout"));
  }
  if (!response.ok || !data) {
    const fallback = {
      403: "This account cannot perform that action.",
      409: "This step has already been completed. Refresh to see the latest status.",
      413: "Choose a file under 4 MB.",
      415: "Choose a clear JPEG or PNG, at least 180 pixels on each side and under 16 megapixels.",
      429: "Too many attempts. Please wait a few minutes before trying again.",
    };
    throw Error(
      data?.fields?.length
        ? "Please check " + data.fields.join(", ") + "."
        : data?.error ||
            fallback[response.status] ||
            "Service unavailable. Check that the API is running and retry.",
    );
  }
  return data;
}
export function useData(path) {
  const [result, set] = useState({});
  const [n, reload] = useState(0);
  useEffect(() => {
    let live = true;
    set({});
    if (path)
      api(path)
        .then((data) => {
          if (live) set({ data });
        })
        .catch((e) => {
          if (live) set({ error: e.message });
        });
    return () => {
      live = false;
    };
  }, [path, n]);
  return { ...result, retry: () => reload((x) => x + 1) };
}
export function useAction() {
  const [busy, set] = useState(false),
    [error, fail] = useState("");
  async function run(fn) {
    if (busy) return;
    set(true);
    fail("");
    try {
      await fn();
    } catch (e) {
      fail(e.message);
    } finally {
      set(false);
    }
  }
  return { busy, error, run, fail };
}
export const label = (s) =>
  ({
    __proto__: null,
    canva: "Canva",
    excel: "Excel",
    react: "React",
    "ui/ux": "UI/UX",
    figma: "Figma",
  })[s] || s?.replace(/^./, (c) => c.toUpperCase());
