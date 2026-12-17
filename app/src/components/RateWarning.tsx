import type { SimulationInputs } from '../engine';
import type { LiveRates } from '../lib/useLiveRates';
import { builtInRates } from '../lib/builtInRates';

/** Shown when the live fetch failed and the plan is still on a built-in rate.
 *  Clears on a successful retry, or once the advisor types over both rates. */
export function RateWarning({
  inp,
  rates,
  presenting,
}: {
  inp: SimulationInputs;
  rates: LiveRates;
  presenting?: boolean;
}) {
  const stale = builtInRates(inp);
  if (!rates.failed || !stale.length) return null;
  const loading = rates.status === 'loading';
  return (
    <div className="warning-banner rate-warning" role="alert">
      <span>
        <strong>Live rates didn’t load.</strong> This plan is using built-in Treasury rates (
        {stale.join(', ')}) that may be out of date, so the amounts shown could be too high or too
        low.{' '}
        {presenting
          ? 'Try again, or close this and enter today’s rates under Assumptions & costs, before you send or print it.'
          : 'Try again, or enter today’s rates under Assumptions & costs.'}
      </span>
      <button type="button" className="view-toggle" onClick={rates.refresh} disabled={loading}>
        {loading ? 'Trying…' : 'Try again'}
      </button>
    </div>
  );
}
