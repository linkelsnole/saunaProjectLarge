type Reading = number | null | undefined;

export function cleanPressure(pressureAt50: Reading, flow: Reading, flowAt50: Reading): number | null {
  if (flow == null || !Number.isFinite(flow) || flow < 0) return null;
  if (flow === 0) return 0;
  if (pressureAt50 == null || !Number.isFinite(pressureAt50) || pressureAt50 < 0 ||
      flowAt50 == null || !Number.isFinite(flowAt50) || flowAt50 <= 0 || flow > flowAt50) return null;
  return pressureAt50 * (flow / flowAt50) ** 2;
}
