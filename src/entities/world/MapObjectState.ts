/**
 * MapObjectState — how far an interactable has been broken or opened. A leaf, so
 * `InteractableRegistry` can name it without importing the store (which would close a cycle once
 * the store reaches the registry through the AI contract's item categories). Re-exported from
 * `gameStore`, so existing imports keep working.
 */
export enum MapObjectState {
  INTACT = 'intact',
  DAMAGED = 'damaged',
  DESTROYED = 'destroyed',
}
