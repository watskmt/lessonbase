"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { messageOf } from "@/lib/db";

/** データを読み込む。key が変わるか reload() を呼ぶと読み直す */
export function useLoad<T>(load: () => Promise<T>, key = "") {
  const [state, setState] = useState<{ data?: T; error?: string; key?: string }>({});
  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const id = ++latest.current;
    try {
      const data = await loadRef.current();
      if (id === latest.current) setState({ data, key });
    } catch (e) {
      if (id === latest.current) setState({ error: messageOf(e), key });
    }
  }, [key]);
  useEffect(() => { void reload(); }, [reload]);

  return { data: state.key === key ? state.data : undefined, error: state.key === key ? state.error : undefined, reload };
}
