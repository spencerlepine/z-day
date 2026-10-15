  -> Migrate enemies + loot tables, + spawn tables!? - /Users/notspencer/workplace/z-day/src/entities/actors/EnemyTypes.ts}

## Enemy throws and projectiles (notes from the mounted-weapons / projectiles migration, 2026-10-15)

What is already in YAML, ready for enemies to point at:

- `content/data/projectiles/` is the registry of what flies (throw type, sprite, trail, explosion effect and sound, shake,
  rocket flight, ground effect). `hostile.yaml` already holds `fireball` and `poison-ball`; a plain enemy lob flies the
  thrown `grenade` (`thrown.yaml`). Schema in its `_common.yaml`.
- `content/config/throwables.yaml` holds the shared flight feel and sounds every throw uses, enemy throws included.
- `src/content/projectiles.ts` `projectileMetadata(id)` turns a projectile into the metadata keys `ThrowableSystem` reads;
  items use it through `_projectileId`. Enemies should use the same: an ability names a projectile id.

What is still in TS, blocked on the enemy migration:

- `src/systems/actors/EnemySystem.ts` `throwAbility` (~line 2360): the ability-kind -> projectile mapping is code
  (`AbilityKind.FIREBALL` -> `'fireball'`, poison -> `'poison-ball'`, otherwise a grenade). It also hard-codes
  `_sprite: 'grenade'`, the icon a plain lob flies as, and the default debuffs (`burn` for a fireball, `poison` for a
  poison ball). Once abilities are YAML, give each throw ability a `projectileId` and an `onHit` / debuff field, and
  drop the branching.
- `src/entities/actors/EnemyAbilities.ts`: the ability shapes (`THROW_GRENADE`, `FIREBALL`, `POISON_BALL`) with their
  numbers (`damage`, `rangeTiles`, `throwSpeed`, `fuseTimer`, `blastRadius`, `cooldown`, `windup`, ...) and
  `POISON_BALL_SOUNDS` (`/audio/sfx/enemies/poison-ball-throw.ogg`, `-impact.ogg`). The numbers stay on the ability
  (like an item keeps its numbers); the sounds are a choice: ability `sound` / `impactSound`, or move the impact sound
  onto the `poison-ball` projectile's `explosionSound`.
- `src/entities/actors/EnemyTypes.ts`: the per-mob ability lists, e.g. the bloater's `THROW_GRENADE` (~line 1057), the
  Sand Golem's `FIREBALL` with sound `/audio/sfx/explosives/fireball.ogg` (~line 1365), the poison thrower's
  `POISON_BALL` (~line 1446). Planned boss throws are only comments today (Junkyard Titan's junk, Mt. Rocky's rocks);
  each will want its own projectile entry (sprite + trail + blast) in `content/data/projectiles/hostile.yaml`.
- Enemy `_debuff`s on projectiles / hostile-mobs (see `content/data/status-effects/TODO.txt`).

When migrating:

- Validation: `src/__tests__/projectiles.test.ts` keeps `ABILITY_PROJECTILES = ['fireball', 'poison-ball']` as the
  list of projectiles named from code. Replace it with the ids the hostile-mob YAML names, so "every projectile is
  used" and "every named projectile exists" read from YAML.
- `projectileMetadata` adds `_throwType: grenade` to a hostile throw's metadata; `spawnGrenade` ignores it (hostile
  throws always fly as a grenade). Keep that, or route enemy throws through the projectile's own `throwType`.
- The projectiles spec still lists fields the engine doesn't read yet: `hitbox`, `pierce`, `lifetime`, `onHit`.
  `onHit` is the natural home for the enemy default debuffs above.
