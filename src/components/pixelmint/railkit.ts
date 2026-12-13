"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Public API exposed by the Tokentill embed script (`/api/embed.js`). */
export interface TokentillApi {
  open: () => void;
  close: () => void;
  refresh: () => Promise<void>;
  setUser: (id: string, email?: string) => Promise<void>;
  getBalance: () => number | null;
}

export interface TokentillBalanceDetail {
  remainingCredits: number | null;
  userId?: string;
}

declare global {
  interface Window {
    Tokentill?: TokentillApi;
  }
  interface WindowEventMap {
    "railkit:balance": CustomEvent<TokentillBalanceDetail>;
  }
}

const SCRIPT_ID = "pixelmint-railkit-embed";
/** Which Tokentill website this copy of the app bills through: ?site=<slug>, default PixelMint. */
export function siteSlug(): string {
  if (typeof window === "undefined") return "pixelmint";
  const s = new URLSearchParams(window.location.search).get("site") || "";
  return /^[a-z0-9-]{1,60}$/.test(s) ? s : "pixelmint";
}

/**
 * Loads the Tokentill credits widget once and keeps it pointed at the signed-in
 * PixelMint user. Returns the live balance plus helpers to open the purchase
 * sheet and refresh the balance.
 */
export function useTokentill(user: { id: string; email: string } | null) {
  const [balance, setBalance] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const userIdRef = useRef<string>("");
  userIdRef.current = user?.id ?? "";

  // Balance events from the widget. Ignore events for a different user (e.g.
  // a late response that arrives right after switching accounts).
  useEffect(() => {
    const onBalance = (event: CustomEvent<TokentillBalanceDetail>) => {
      const detail = event.detail;
      if (!userIdRef.current) return;
      if (detail.userId !== undefined && detail.userId !== userIdRef.current) return;
      setBalance(
        typeof detail.remainingCredits === "number" ? detail.remainingCredits : null
      );
    };
    window.addEventListener("railkit:balance", onBalance);
    return () => window.removeEventListener("railkit:balance", onBalance);
  }, []);

  const userId = user?.id ?? "";
  const email = user?.email ?? "";

  useEffect(() => {
    setBalance(null);

    if (!userId) {
      // Signed out: detach the widget from the previous user, if loaded.
      if (window.Tokentill) void window.Tokentill.setUser("", "");
      return;
    }

    if (window.Tokentill) {
      // Script already loaded (same page session): switch user. This also
      // re-fetches the balance, so returning from checkout shows new credits.
      setReady(true);
      void window.Tokentill.setUser(userId, email);
      return;
    }

    if (document.getElementById(SCRIPT_ID)) return; // still loading

    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.src = "/api/embed.js";
    script.async = true;
    script.setAttribute("data-project", siteSlug());
    script.setAttribute("data-user", userId);
    script.setAttribute("data-email", email);
    script.setAttribute("data-pill", "false");
    script.onload = () => {
      setReady(true);
      const rk = window.Tokentill;
      if (!rk) return;
      // The user may have changed while the script was downloading.
      if (userIdRef.current && userIdRef.current !== userId) {
        void rk.setUser(userIdRef.current, email);
      } else {
        // Picks up a fresh balance after returning from a Stripe receipt.
        void rk.refresh();
      }
    };
    document.body.appendChild(script);
  }, [userId, email]);

  const openStore = useCallback((fallbackUrl?: string) => {
    if (window.Tokentill) {
      window.Tokentill.open();
    } else if (fallbackUrl) {
      window.location.href = fallbackUrl;
    }
  }, []);

  const refresh = useCallback(async () => {
    if (window.Tokentill) await window.Tokentill.refresh();
  }, []);

  return { balance, setBalance, ready, openStore, refresh };
}
