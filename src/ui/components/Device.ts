/**
 * Device detection — the one place that decides "is this a touch device?".
 *
 * Lives in `components/` rather than inside the touch overlay because two unrelated
 * surfaces ask the question: `TouchControlsOverlay` decides whether to install itself, and
 * `GuideScreenUI` decides whether to draw the on-screen control diagram. A screen importing
 * an overlay just to borrow this predicate was the only reason those two folders touched.
 */

/**
 * True on a touch-first user agent.
 *
 * Deliberately a user-agent test rather than a feature test: the question being asked is
 * "should this player be given thumb controls?", which is about the device's *form factor*,
 * not about whether a touch API happens to exist (a touchscreen laptop answers yes to the
 * feature test and should still get the keyboard UI).
 */
export function isMobile(): boolean {
  const userAgent = window.navigator.userAgent;
  const isMobileDevice = /iPad|iPhone|iPod|android|webOS/i.test(userAgent);
  return isMobileDevice;
}
