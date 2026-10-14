// Mask morphology over a w×h grid (1 = in). Anything past the grid counts as outside.
export type Mask = Uint8Array;

const D1 = 1;
const D2 = Math.SQRT2;

// Per cell of `mask`: its distance to the nearest cell outside it (0 outside). Two-pass chamfer.
function distOut(mask: Mask, w: number, h: number): Float32Array {
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = mask[i] ? 1e9 : 0;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (d[i]) d[i] = Math.min(d[i], at(x - 1, y) + D1, at(x, y - 1) + D1, at(x - 1, y - 1) + D2, at(x + 1, y - 1) + D2);
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (d[i]) d[i] = Math.min(d[i], at(x + 1, y) + D1, at(x, y + 1) + D1, at(x + 1, y + 1) + D2, at(x - 1, y + 1) + D2);
    }
  }
  return d;
}

const not = (m: Mask): Mask => m.map((v) => (v ? 0 : 1));
const and = (a: Mask, b: Mask): Mask => a.map((v, i) => (v && b[i] ? 1 : 0));
const or = (a: Mask, b: Mask): Mask => a.map((v, i) => (v || b[i] ? 1 : 0));

// Cells more than `r` inside the mask / within `r` of it.
function erode(m: Mask, w: number, h: number, r: number): Mask {
  const d = distOut(m, w, h);
  return m.map((_, i) => (d[i] > r ? 1 : 0));
}
function dilate(m: Mask, w: number, h: number, r: number): Mask {
  const d = distOut(not(m), w, h);
  return m.map((_, i) => (d[i] <= r ? 1 : 0));
}

// 4-connected components: a label per cell (-1 outside) and each label's size.
function components(m: Mask, w: number, h: number) {
  const label = new Int32Array(w * h).fill(-1);
  const sizes: number[] = [];
  const stack: number[] = [];
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || label[s] >= 0) continue;
    const id = sizes.length;
    let n = 0;
    label[s] = id;
    stack.push(s);
    while (stack.length) {
      const i = stack.pop()!;
      n++;
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j >= 0 && j < m.length && m[j] && label[j] < 0) {
          label[j] = id;
          stack.push(j);
        }
      }
    }
    sizes.push(n);
  }
  return { label, sizes };
}

// The mask without components under `min` cells.
function dropSmall(m: Mask, w: number, h: number, min: number): Mask {
  const { label, sizes } = components(m, w, h);
  return m.map((v, i) => (v && sizes[label[i]] >= min ? 1 : 0));
}

// Rounded: no arm or notch narrower than `r`, no region under `minArea`, no pocket under `minHole`.
function clean(m: Mask, w: number, h: number, r: number, minArea: number, minHole: number): Mask {
  const opened = dilate(erode(m, w, h, r), w, h, r);
  const closed = erode(dilate(opened, w, h, r), w, h, r);
  const filled = not(dropSmall(not(closed), w, h, minHole));
  return dropSmall(filled, w, h, minArea);
}

export { distOut, not, and, or, erode, dilate, components, dropSmall, clean };
