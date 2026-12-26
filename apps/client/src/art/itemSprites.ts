import type { PixelSpriteDef } from './types';
import { ITEM_SPRITES_PART_1 } from './itemSpritesPart1';
import { ITEM_SPRITES_PART_2 } from './itemSpritesPart2';

export const ITEM_PIXEL_SPRITES: Record<string, PixelSpriteDef> = {
  ...ITEM_SPRITES_PART_1,
  ...ITEM_SPRITES_PART_2,
};

export function getItemPixelSprite(itemId: string): { key: string; def: PixelSpriteDef } {
  const def = ITEM_PIXEL_SPRITES[itemId] ?? ITEM_SPRITES_PART_1.iron_blade;
  return { key: `item_${itemId}`, def };
}
