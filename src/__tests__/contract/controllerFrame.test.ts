// Contract test. If this fails, the game change is wrong. Editing this file is a schema_version bump.
import { describe, expect, it } from 'vitest';
import {
  Button,
  Dpad,
  InvalidControllerFrameError,
  mergeFrames,
  parseControllerFrame,
} from '../../contract/ControllerFrame';

describe('parseControllerFrame — valid frames normalize', () => {
  it('accepts every d-pad value with nothing pressed', () => {
    for (const dpad of Object.values(Dpad)) {
      expect(parseControllerFrame({ dpad, pressed: [] })).toEqual({ dpad, pressed: [] });
    }
  });

  it('accepts every button alone', () => {
    for (const button of Object.values(Button)) {
      expect(parseControllerFrame({ dpad: 'none', pressed: [button] })).toEqual({ dpad: Dpad.NONE, pressed: [button] });
    }
  });

  it('accepts all ten buttons at once', () => {
    expect(parseControllerFrame({ dpad: 'up_left', pressed: Object.values(Button) }).pressed).toEqual(Object.values(Button));
  });

  it('sorts pressed into canonical button order', () => {
    expect(parseControllerFrame({ dpad: 'down', pressed: ['MINUS', 'A', 'R', 'X'] }))
      .toEqual({ dpad: Dpad.DOWN, pressed: [Button.A, Button.X, Button.R, Button.MINUS] });
  });

  it('returns a fresh object, never the input', () => {
    const raw = { dpad: 'none', pressed: ['A'] };
    const parsed = parseControllerFrame(raw);
    expect(parsed).not.toBe(raw);
    expect(parsed.pressed).not.toBe(raw.pressed);
  });
});

describe('parseControllerFrame — every invalid shape throws', () => {
  const invalid: [string, unknown][] = [
    ['null', null],
    ['undefined', undefined],
    ['a number', 7],
    ['a string', 'up'],
    ['an array', ['none', []]],
    ['missing dpad', { pressed: [] }],
    ['missing pressed', { dpad: 'none' }],
    ['an unknown dpad', { dpad: 'north', pressed: [] }],
    ['a dpad in the wrong case', { dpad: 'UP', pressed: [] }],
    ['a non-string dpad', { dpad: 1, pressed: [] }],
    ['pressed not an array', { dpad: 'none', pressed: 'A' }],
    ['pressed as an object', { dpad: 'none', pressed: { 0: 'A' } }],
    ['an unknown button', { dpad: 'none', pressed: ['START'] }],
    ['a button in the wrong case', { dpad: 'none', pressed: ['a'] }],
    ['a non-string button', { dpad: 'none', pressed: [0] }],
    ['a null button', { dpad: 'none', pressed: [null] }],
    ['a duplicate button', { dpad: 'none', pressed: ['A', 'A'] }],
    ['an extra key', { dpad: 'none', pressed: [], stick: 0.5 }],
  ];
  for (const [label, raw] of invalid) {
    it(`rejects ${label}`, () => {
      expect(() => parseControllerFrame(raw)).toThrow(InvalidControllerFrameError);
    });
  }
});

describe('mergeFrames', () => {
  it('unions the buttons and prefers the gamepad d-pad', () => {
    const keyboard = { dpad: Dpad.LEFT, pressed: [Button.X] };
    const pad = { dpad: Dpad.UP, pressed: [Button.A] };
    expect(mergeFrames(keyboard, pad)).toEqual({ dpad: Dpad.UP, pressed: [Button.A, Button.X] });
  });

  it('takes the other d-pad when the gamepad is neutral', () => {
    expect(mergeFrames({ dpad: Dpad.DOWN_RIGHT, pressed: [] }, { dpad: Dpad.NONE, pressed: [] }).dpad).toBe(Dpad.DOWN_RIGHT);
  });
});
