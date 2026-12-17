import type { SimulationInputs } from '../engine';
import { defaultInputs } from '../engine/defaults';

/** Labels of the CMT rates still at their built-in default, i.e. neither fetched nor typed over. */
export function builtInRates(inp: Pick<SimulationInputs, 'cmt10yr' | 'cmt1yr'>): string[] {
  const label = (name: string, v: number) => `${name} ${+(v * 100).toFixed(3)}%`;
  return [
    ...(inp.cmt10yr === defaultInputs.cmt10yr ? [label('10-year', inp.cmt10yr)] : []),
    ...(inp.cmt1yr === defaultInputs.cmt1yr ? [label('1-year', inp.cmt1yr)] : []),
  ];
}
