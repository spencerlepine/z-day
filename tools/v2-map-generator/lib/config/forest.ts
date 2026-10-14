// Forest engine tunables (lib/forest/); each biome's cover and trees are its `forest` rule
// (lib/config/biomes/<id>.ts), built from the tier helpers below. Tiles unless noted.
import type { ForestRule } from './biomes/index.ts';

const FOREST = {
  scale: 30, // size of the world's forest blobs
  blend: 12, // cover crosses a biome border over this many tiles
  edge: 0.02, // density below this has no trees
  mid: 0.25, // density from which clusters and pairs join the singles
  core: 0.6, // density from which trees are packed solid
  spacing: 4, // free tiles between trees at the edge, shrinking to 0 at the core
  corridor: 2, // kept clear either side of every route and building foundation
  block: 32, // tiles visited in one hashed shuffle, so the packing has no scan-line bias
  column: 2, // width of a core column; odd columns start `stagger` rows lower so the crowns' tunnels do not line up
  stagger: 2,
};

type Tiers = Pick<ForestRule, 'trees' | 'fill'>;
const each = (species: string[], name: (s: string) => string, weight: number) => Object.fromEntries(species.map((s) => [name(s), weight]));

// Living trees of these species (fir, hemlock, oak, prunus): singles at the edge, pairs / trios / big singles in
// the middle, clusters in the core, singles and stumps to plug it.
function living(species: string[]): Tiers {
  const t = (s: string) => (kind: string) => `${s}-tree-${kind}`;
  const all = (kind: string, weight: number) => each(species, (s) => t(s)(kind), weight);
  return {
    trees: {
      edge: { ...all('small-variation-*', 3), ...all('medium-variation-*', 2), ...all('small-dead', 0.5), ...each(species, (s) => `${s}-stump-small`, 0.5) },
      mid: { ...all('pair-medium-*', 2), ...all('trio-medium-*', 2), ...all('large-variation-*', 2), ...all('medium-variation-*', 2), ...all('large-dead', 0.3) },
      core: { ...all('cluster-large-*', 3), ...all('cluster-medium-*', 2), ...all('trio-large-*', 2) },
    },
    fill: { ...all('medium-variation-*', 2), ...all('small-variation-*', 2), ...each(species, (s) => `${s}-stump-small`, 1) },
  };
}

// Dead trees of these species: bare singles throughout, the big ones in the core.
function dead(species: string[]): Tiers {
  const all = (kind: string, weight: number) => each(species, (s) => `${s}-tree-${kind}`, weight);
  return {
    trees: {
      edge: { ...all('small-dead', 3), ...each(species, (s) => `${s}-stump-small`, 2) },
      mid: { ...all('medium-dead', 3), ...all('small-dead', 1), ...all('large-dead', 1) },
      core: { ...all('large-dead', 3), ...all('medium-dead', 2) },
    },
    fill: { ...all('small-dead', 2), ...each(species, (s) => `${s}-stump-small`, 1) },
  };
}

// Art not drawn yet (autumn-wood, savanna, mangrove, badlands, basalt, volcano): the placeholder tree, 1x1.
// Swap for real trees by naming them in the biome's own `trees`.
function placeholder(): Tiers {
  const one = { 'placeholder-tree': 1 };
  return { trees: { edge: one, mid: one, core: one }, fill: one };
}

export { FOREST, living, dead, placeholder };
