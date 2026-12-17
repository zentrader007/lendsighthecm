import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import type { SimulationInputs } from '../engine';
import { fetchLiveCMT } from './cmt';

export interface LiveRates {
  status: 'idle' | 'loading' | 'ok' | 'error';
  asOf?: string;
  /** The last completed fetch failed. Stays true during a retry, so the warning doesn't flicker. */
  failed: boolean;
  refresh: () => Promise<void>;
}

/** Live 10yr & 1yr CMT. On failure the rate fields keep their current values. */
export function useLiveRates(setInp: Dispatch<SetStateAction<SimulationInputs>>): LiveRates {
  const [state, setState] = useState<Omit<LiveRates, 'refresh'>>({ status: 'idle', failed: false });

  const refresh = useCallback(async () => {
    setState((s) => ({ ...s, status: 'loading' }));
    try {
      const data = await fetchLiveCMT();
      setInp((p) => ({
        ...p,
        cmt10yr: data.cmt10yr,
        cmt1yr: data.cmt1yr,
        futureCMT10yr: data.cmt10yr,
      }));
      setState({ status: 'ok', asOf: data.asOf, failed: false });
    } catch {
      setState({ status: 'error', failed: true });
    }
  }, [setInp]);

  return useMemo(() => ({ ...state, refresh }), [state, refresh]);
}
