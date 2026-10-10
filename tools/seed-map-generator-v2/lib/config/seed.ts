// THE world seed. Every random choice the generator makes derives from this one string, through
// `seeded(scope)` in lib/random.ts — never Math.random, Date or anything else. Same seed, same world;
// change it for a different one.
const WORLD_SEED = 'zday-7Hq2xWm9';

export { WORLD_SEED };
