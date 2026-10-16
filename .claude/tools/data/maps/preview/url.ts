// The preview's view state in the query string, so a refresh lands in the same place: x, y are the
// screen-center tile, `layer` the indoor storey (0 ground, negative below).
export interface UrlView {
  mode: string;
  layer: number;
  markers: boolean;
  zoom?: number;
  x?: number;
  y?: number;
}

let timer: ReturnType<typeof setTimeout> | undefined;
export function saveUrl(v: UrlView) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const q = new URLSearchParams({ mode: v.mode });
    if (v.mode === 'indoor') q.set('layer', String(v.layer));
    if (!v.markers) q.set('markers', 'off');
    q.set('zoom', v.zoom!.toFixed(4));
    q.set('x', v.x!.toFixed(1));
    q.set('y', v.y!.toFixed(1));
    history.replaceState(null, '', `?${q}`);
  }, 200);
}

// The saved view; `zoom` / `x` / `y` are left out unless all three are valid.
export function readUrl(): UrlView {
  const q = new URLSearchParams(location.search);
  const layer = Number(q.get('layer'));
  const v: UrlView = { mode: q.get('mode') === 'indoor' ? 'indoor' : 'overworld', layer: Number.isInteger(layer) ? layer : 0, markers: q.get('markers') !== 'off' };
  const [zoom, x, y] = ['zoom', 'x', 'y'].map((k) => Number(q.get(k)));
  if (q.has('zoom') && zoom > 0 && Number.isFinite(x) && Number.isFinite(y)) Object.assign(v, { zoom, x, y });
  return v;
}
