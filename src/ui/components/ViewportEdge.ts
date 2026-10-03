/** A point on the viewport, as an offset from its centre in CSS pixels. */
export interface ViewportPoint {
  x: number;
  y: number;
}

/**
 * Where the centre of an icon goes on a `viewportW`×`viewportH` viewport, given the target's
 * offset from the viewport's centre in px. **The one edge-pinning rule**, shared by the minimap's
 * markers and blips and the full-screen map's player mark.
 *
 * A target inside the viewport stays exactly where it is. One outside is pulled back along the
 * ray from the centre until it lies *on* the viewport's edge, so it points the right way.
 */
export function clampToViewportEdge(
  dx: number,
  dy: number,
  viewportW: number,
  viewportH: number,
): ViewportPoint {
  const limitX = viewportW / 2;
  const limitY = viewportH / 2;
  // The fraction of the way out at which the ray meets each pair of edges; the nearer one wins.
  const t = Math.min(
    dx === 0 ? Infinity : limitX / Math.abs(dx),
    dy === 0 ? Infinity : limitY / Math.abs(dy),
  );
  if (t >= 1) return { x: dx, y: dy };
  return { x: dx * t, y: dy * t };
}
