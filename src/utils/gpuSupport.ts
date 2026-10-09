/**
 * gpuSupport — whether WebGL is backed by a real GPU, and how to turn it on if not.
 *
 * With the browser's hardware acceleration off (or the GPU blocklisted), WebGL still works but
 * runs on a software rasterizer (SwiftShader, llvmpipe, WARP), and the game renders a black world.
 * `failIfMajorPerformanceCaveat` is the spec's own test for that; the renderer string is a
 * fallback for browsers that hand out a software context anyway.
 */

const SOFTWARE_RENDERER = /swiftshader|llvmpipe|software|basic render/i;

let cached: boolean | null = null;

/** True when WebGL runs on hardware. Probed once, on a throwaway canvas. */
export function hasHardwareWebGL(): boolean {
  if (cached !== null) return cached;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true })
    ?? canvas.getContext('webgl', { failIfMajorPerformanceCaveat: true });
  if (!gl) return (cached = false);
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return (cached = !SOFTWARE_RENDERER.test(renderer));
}

/** Where this browser keeps its hardware acceleration toggle, as a line of player-facing text. */
export function hardwareAccelerationHint(): string {
  const ua = navigator.userAgent;
  if (ua.includes('Firefox/')) {
    return 'Settings → General → Performance: uncheck "Use recommended performance settings", then check "Use hardware acceleration when available".';
  }
  if (ua.includes('Edg/')) return 'Turn on "Use graphics acceleration when available" in edge://settings/system, then relaunch.';
  if (ua.includes('Chrome/')) return 'Turn on "Use graphics acceleration when available" in chrome://settings/system, then relaunch.';
  return 'Turn on hardware acceleration in your browser settings, then relaunch.';
}
