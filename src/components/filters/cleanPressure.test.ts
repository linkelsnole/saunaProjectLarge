import { expect, it } from 'vitest';
import { cleanPressure } from './cleanPressure';

it('uses the square of measured flow relative to the calibration point', () => {
  expect(cleanPressure(80, 500, 1000)).toBe(20);
  expect(cleanPressure(80, 1000, 1000)).toBe(80);
  expect(cleanPressure(null, 0, null)).toBe(0);
  for (const flow of [undefined, -1, 1001, NaN]) expect(cleanPressure(80, flow, 1000)).toBeNull();
  expect(cleanPressure(80, 500, 0)).toBeNull();
});
