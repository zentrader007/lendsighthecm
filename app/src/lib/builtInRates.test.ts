import { describe, it, expect } from 'vitest';
import { builtInRates } from './builtInRates';
import { defaultInputs } from '../engine/defaults';

describe('builtInRates', () => {
  it('names both rates when neither was fetched nor typed over', () => {
    expect(builtInRates(defaultInputs)).toEqual(['10-year 4.38%', '1-year 3.75%']);
  });

  it('keeps naming the one rate the advisor has not replaced', () => {
    expect(builtInRates({ ...defaultInputs, cmt10yr: 0.0499 })).toEqual(['1-year 3.75%']);
  });

  it('is empty once both rates are replaced', () => {
    expect(builtInRates({ cmt10yr: 0.0499, cmt1yr: 0.0473 })).toEqual([]);
  });
});
