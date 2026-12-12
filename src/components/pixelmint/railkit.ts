"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Public API exposed by the RailKit embed script (`/api/embed.js`). */
export interface RailKitApi {
  open: () => void;
  close: () => void;
  refresh: () => Promise<void>;
  setUser: (id: string, email?: string) => Promise<void>;
  getBalance: () => number | null;
}

export interface RailKitBalanceDetail {
  remainingCredits: number | null;
  userId?: string;
}

declare global {
  interface Window {
    RailKit?: RailKitApi;
  }
  interface WindowEventMap {
    "railkit:balance": CustomEvent<RailKitBalanceDetail>;
  }
}

const SCRIPT_ID = "pixelmint-railkit-embed";
const PROJECT_SLUG = "pixelmint";

/**
 * Loads the RailKit credits widget once and keeps it pointed at the signed-in
 * PixelMint user. Returns the live balance plus helpers to open the purchase
 * sheet and refresh the balance.
 */
export function useRailKit(user: { id: string; email: string } | null) {
  const [balance, setBalance] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const userIdRef = useRef<string>("");
  userIdRef.current = user?.id ?? "";

  // Balance events from the widget. Ignore events for a different user (e.g.
  // a late response that arrives right after switching accounts).
  useEffect(() => {
    const onBalance = (event: CustomEvent<RailKitBalanceDetail>) => {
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
      if (window.RailKit) void window.RailKit.setUser("", "");
      return;
    }

    if (window.RailKit) {
      // Script already loaded (same page session): switch user. This also
      // re-fetches the balance, so returning from checkout shows new credits.
      setReady(true);
      void window.RailKit.setUser(userId, email);
      return;
    }

    if (document.getElementById(SCRIPT_ID)) return; // still loading

    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.src = "/api/embed.js";
    script.async = true;
    script.setAttribute("data-project", PROJECT_SLUG);
    script.setAttribute("data-user", userId);
    script.setAttribute("data-email", email);
    script.setAttribute("data-pill", "false");
    script.onload = () => {
      setReady(true);
      const rk = window.RailKit;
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
    if (window.RailKit) {
      window.RailKit.open();
    } else if (fallbackUrl) {
      window.location.href = fallbackUrl;
    }
  }, []);

  const refresh = useCallback(async () => {
    if (window.RailKit) await window.RailKit.refresh();
  }, []);

  return { balance, setBalance, ready, openStore, refresh };
}
