// Asks the server again every few seconds while the page is visible. One request at a time, and
// the returned function asks right now.

import { useCallback, useEffect, useRef } from 'react';

export function usePoll(task: () => Promise<void>, everyMs: number): () => Promise<void> {
  const latest = useRef(task);
  latest.current = task;
  const running = useRef<Promise<void> | null>(null);
  const again = useRef(false);

  const run = useCallback((): Promise<void> => {
    if (running.current) {
      // What is in flight may have started before the change the caller wants to see.
      again.current = true;
      return running.current;
    }
    const loop = async () => {
      do {
        again.current = false;
        await latest.current();
      } while (again.current);
    };
    running.current = loop().finally(() => {
      running.current = null;
    });
    return running.current;
  }, []);

  useEffect(() => {
    void run();
    const timer = setInterval(() => {
      if (!document.hidden) void run();
    }, everyMs);
    return () => clearInterval(timer);
  }, [run, everyMs]);

  return run;
}
