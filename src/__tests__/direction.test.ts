import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  animationRow, applyDirectionalMirror, Direction, facing8FromVector, facingFromVelocity, isLeftFacing,
  vectorFromDirection, angleFromDirection,
} from '../entities/Direction';

const PLAYER_SHEETS = ['idle', 'walk', 'run', 'attack', 'interact', 'roll', 'death'];
const PLAYER_DIR = resolve(__dirname, '../assets/sprites/characters/player');

describe('eight-way facing', () => {
  it('faces the diagonal when both axes are held, and the axis when one is', () => {
    expect(facing8FromVector(1, 1)).toBe(Direction.DOWN_RIGHT);
    expect(facing8FromVector(-1, 1)).toBe(Direction.DOWN_LEFT);
    expect(facing8FromVector(1, -1)).toBe(Direction.UP_RIGHT);
    expect(facing8FromVector(-1, -1)).toBe(Direction.UP_LEFT);
    expect(facing8FromVector(0, 1)).toBe(Direction.DOWN);
    expect(facing8FromVector(0, -1)).toBe(Direction.UP);
    expect(facing8FromVector(-1, 0)).toBe(Direction.LEFT);
    expect(facing8FromVector(1, 0)).toBe(Direction.RIGHT);
  });

  it('keeps every AI facing four-way, since only the player has diagonal art', () => {
    const cardinal = new Set([Direction.UP, Direction.DOWN, Direction.LEFT, Direction.RIGHT]);
    for (const [x, y] of [[1, 1], [-1, 1], [1, -1], [-1, -1], [0.3, 0.9], [-0.9, 0.2]]) {
      expect(cardinal.has(facingFromVelocity(x, y))).toBe(true);
    }
  });

  it('plays each left-hand facing as its right-hand row, mirrored', () => {
    expect(animationRow(Direction.LEFT)).toBe(Direction.RIGHT);
    expect(animationRow(Direction.DOWN_LEFT)).toBe(Direction.DOWN_RIGHT);
    expect(animationRow(Direction.UP_LEFT)).toBe(Direction.UP_RIGHT);
    for (const d of Object.values(Direction)) {
      const sprite = { scale: { x: 1 }, anchor: { x: 0 } };
      applyDirectionalMirror(sprite, d);
      expect(sprite.scale.x).toBe(isLeftFacing(d) ? -1 : 1);
      // a mirrored row is always a right-hand one, never another left one
      expect(isLeftFacing(animationRow(d))).toBe(false);
    }
  });

  it('points every facing along a unit vector that agrees with its angle', () => {
    for (const d of Object.values(Direction)) {
      const v = vectorFromDirection(d);
      const a = angleFromDirection(d);
      expect(Math.hypot(v.x, v.y)).toBeCloseTo(1);
      expect(Math.cos(a)).toBeCloseTo(v.x);
      expect(Math.sin(a)).toBeCloseTo(v.y);
    }
  });

  it('has a row for every facing the player can produce, in every player sheet', () => {
    const rows = new Set(Object.values(Direction).map(animationRow));
    for (const sheet of PLAYER_SHEETS) {
      const atlas = JSON.parse(readFileSync(resolve(PLAYER_DIR, `${sheet}.json`), 'utf8'));
      for (const row of rows) {
        expect(atlas.animations[`${sheet}_${row}`], `${sheet}.json is missing ${sheet}_${row}`).toBeDefined();
      }
    }
  });
});
