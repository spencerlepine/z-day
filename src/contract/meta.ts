/**
 * meta — everything the training side needs to size its network and decode the game, from one
 * call. Lists come straight from the contract enums, in declaration order, so the order *is* the
 * index a one-hot encoding uses — which is why those enums are append-only.
 */
import { GAME_VERSION, SIM_DT } from '../constants';
import { Direction } from '../entities/Direction';
import {
  ContractInputMode,
  DebuffCategory,
  EntityCategory,
  EquipSlot,
  InventorySubMode,
  ItemCategoryContract,
  MenuCursorRegion,
  MenuSurface,
  PickupSource,
  SleepRefusal,
  TileCategory,
} from './Categories';
import { Button, Dpad } from './ControllerFrame';
import { ContractEventType } from './Events';
import { DEBUFF_FLAGS, ENTITY_SLOTS, INVENTORY_SLOTS, SCHEMA_VERSION, TILE_GRID, WEAPON_SLOTS } from './Observation';

/** Simulation rate: ticks per second of game time, from the loop's fixed step. */
export const TICK_RATE = Math.round(1 / SIM_DT);

export interface ContractMeta {
  schema_version: number;
  game_version: string;
  tick_rate: number;
  buttons: Button[];
  dpad: Dpad[];
  event_types: ContractEventType[];
  observation_sizes: {
    tile_grid: number;
    entity_slots: number;
    inventory_slots: number;
    weapon_slots: number;
    debuff_flags: number;
  };
  tile_categories: TileCategory[];
  entity_categories: EntityCategory[];
  item_categories: ItemCategoryContract[];
  debuff_categories: DebuffCategory[];
  menu_surfaces: MenuSurface[];
  menu_cursor_regions: MenuCursorRegion[];
  input_modes: ContractInputMode[];
  inventory_sub_modes: InventorySubMode[];
  pickup_sources: PickupSource[];
  equip_slots: EquipSlot[];
  sleep_refusals: SleepRefusal[];
  facings: Direction[];
}

export function meta(): ContractMeta {
  return {
    schema_version: SCHEMA_VERSION,
    game_version: GAME_VERSION,
    tick_rate: TICK_RATE,
    buttons: Object.values(Button),
    dpad: Object.values(Dpad),
    event_types: Object.values(ContractEventType),
    observation_sizes: {
      tile_grid: TILE_GRID,
      entity_slots: ENTITY_SLOTS,
      inventory_slots: INVENTORY_SLOTS,
      weapon_slots: WEAPON_SLOTS,
      debuff_flags: DEBUFF_FLAGS,
    },
    tile_categories: Object.values(TileCategory),
    entity_categories: Object.values(EntityCategory),
    item_categories: Object.values(ItemCategoryContract),
    debuff_categories: Object.values(DebuffCategory),
    menu_surfaces: Object.values(MenuSurface),
    menu_cursor_regions: Object.values(MenuCursorRegion),
    input_modes: Object.values(ContractInputMode),
    inventory_sub_modes: Object.values(InventorySubMode),
    pickup_sources: Object.values(PickupSource),
    equip_slots: Object.values(EquipSlot),
    sleep_refusals: Object.values(SleepRefusal),
    facings: Object.values(Direction),
  };
}
