import type { Dispatch, SetStateAction } from 'react';
import type {
  CashMode,
  RateScenario,
  RateSourceMode,
  SimulationInputs,
  SimulationResult,
} from '../engine';
import type { LiveRates } from '../lib/useLiveRates';

export const RATE_MODES: readonly RateSourceMode[] = ['Assumed', 'Historical'];

export const CASH_MODES: readonly CashMode[] = ['Draw', 'Deposit'];

export const RATE_SCENARIOS: readonly RateScenario[] = [
  'Flat (assumed)',
  'Rates +2%',
  'Rates -2%',
  'Replay 1986-2024',
  'Custom (per-year)',
];

/** Props for the advisor layout. App.tsx owns the state; the view renders it. */
export interface AdvisorProps {
  inp: SimulationInputs;
  setInp: Dispatch<SetStateAction<SimulationInputs>>;
  result: SimulationResult;
  rates: LiveRates;
  /** Open the Client Presentation builder for the current scenario, carrying
   *  the advisor's target-age marker (if one is set) into the report. */
  openPresentation: (targetAge?: number) => void;
}
