"use client";

import { useEffect } from "react";

/**
 * Platform-operator sign-in: visiting any page with `?admin=<token>` exchanges
 * the token for an HttpOnly operator cookie, strips it from the address bar and
 * opens the dashboard.
 */
export function OperatorUnlock() {
  useEffect(() => {
    const url = new URL(window.location.href);
    const token = url.searchParams.get("admin");
    if (!token) return;
    url.searchParams.delete("admin");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    fetch("/api/admin/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then((r) => {
        if (r.ok) window.location.assign("/dashboard");
      })
      .catch(() => {});
  }, []);
  return null;
}
