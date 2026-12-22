import type { ConstructType } from '@arena/shared';
import type { PixelSpriteDef } from './types';
import { SPRITES_PART_1 } from './spritesPart1';
import { SPRITES_PART_2 } from './spritesPart2';

export const PIXEL_SPRITES: Record<string, PixelSpriteDef> = {
  ...SPRITES_PART_1,
  ...SPRITES_PART_2,
};

export function resolveSpriteKey(
  championId: string,
  constructType?: ConstructType,
  isSummon?: boolean
): string {
  if (constructType && PIXEL_SPRITES[constructType]) {
    return constructType;
  }
  if (PIXEL_SPRITES[championId]) {
    return championId;
  }
  if (championId.includes('bone') || championId.includes('wall') || (isSummon && !constructType)) {
    return 'bone_wall';
  }
  return 'pve_guardian';
}

export function getPixelSprite(
  championId: string,
  constructType?: ConstructType,
  isSummon?: boolean
): { key: string; def: PixelSpriteDef } {
  const key = resolveSpriteKey(championId, constructType, isSummon);
  return { key, def: PIXEL_SPRITES[key] ?? PIXEL_SPRITES.pve_guardian };
}
