// The indoor storeys the preview can show, from the world graph: 0 is ground level, +1 a floor up,
// -1 a floor down (lib/layout.ts). Listed top floor first, as a building's floors stack.

export const labelOf = (storey: number): string =>
  storey === 0 ? 'ground' : storey > 0 ? `storey ${storey}` : storey === -1 ? 'basement' : `basement ${-storey}`;

// The layer dropdown's entries: one per storey, labelled with how many rooms sit on it.
export function storeyOptions(storeys: number[], rooms: { storey: number }[]): HTMLOptionElement[] {
  return storeys.map((s) => new Option(`${labelOf(s)} (${rooms.filter((m) => m.storey === s).length})`, String(s)));
}

// Every storey from the highest to the lowest, with the ones no room sits on left out.
export function storeysOf(rooms: { storey: number }[]): number[] {
  return [...new Set(rooms.map((m) => m.storey))].sort((a, b) => b - a);
}

// The storey `steps` floors up (or down, negative) from `from` among `storeys` (highest first), stopping
// at the top or bottom one. From a storey that does not exist, counts from ground level.
export function stepStorey(storeys: number[], from: number, steps: number): number {
  const i = storeys.indexOf(from);
  const at = i < 0 ? Math.max(0, storeys.indexOf(0)) : i;
  return storeys[Math.min(storeys.length - 1, Math.max(0, at - steps))] ?? 0;
}
