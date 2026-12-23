/* oxlint-disable react/exhaustive-effect-dependencies -- `load` is a new function each render; `id`, `version` and `attempt` say when its answer changes */
import { useEffect, useState } from "react";

export interface OpenBotData<T> {
  /** Null until the first answer. */
  readonly data: T | null;
  readonly error: string | null;
  readonly reload: () => void;
}

/**
 * Reads something from the OpenBot server for as long as a screen shows it.
 * `id` names what is shown; `version` changes when it is out of date, and keeps the old data meanwhile.
 */
export function useOpenBotData<T>(
  id: string | null,
  version: number | string,
  load: () => Promise<T>,
): OpenBotData<T> {
  const [state, setState] = useState<{ id: string | null; data: T | null; error: string | null }>({
    id: null,
    data: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fetches from the OpenBot server
  useEffect(() => {
    if (id === null) return;
    let stale = false;
    load().then(
      (data) => {
        if (!stale) setState({ id, data, error: null });
      },
      (error: unknown) => {
        if (stale) return;
        const message = error instanceof Error ? error.message : String(error);
        setState((current) => ({
          id,
          data: current.id === id ? current.data : null,
          error: message,
        }));
      },
    );
    return () => {
      stale = true;
    };
  }, [id, version, attempt]);
  const current = state.id === id;
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    reload: () => setAttempt((value) => value + 1),
  };
}
