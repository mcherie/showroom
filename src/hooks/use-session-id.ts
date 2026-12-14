"use client";

import { nanoid } from "nanoid";
import { useEffect, useState } from "react";

const SESSION_ID_KEY = "hot-takes-session-id";

/**
 * Hook to get or create a persistent session ID.
 * Uses localStorage to persist across page refreshes.
 * Returns null during SSR/hydration.
 */
export function useSessionId(): string | null {
  const [sessionId, setSessionId] = useState<string | null>(null);

  useEffect(() => {
    let id = localStorage.getItem(SESSION_ID_KEY);
    if (!id) {
      id = nanoid();
      localStorage.setItem(SESSION_ID_KEY, id);
    }
    setSessionId(id);
  }, []);

  return sessionId;
}
