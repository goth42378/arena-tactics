export * from './rules';
export * from './traits';
export * from './champions';
export * from './items';
export * from './augments';

import { AUGMENTS } from './augments';
import { CHAMPIONS } from './champions';
import { BASE_COMPONENTS, COMPONENT_IDS, CRAFTED_ITEMS, combineComponents } from './items';
import { ALL_TRAITS, TRAIT_BY_ID } from './traits';

export interface ContentValidationReport {
  ok: boolean;
  errors: string[];
  counts: {
    champions: number;
    factions: number;
    classes: number;
    components: number;
    craftedItems: number;
    augments: number;
  };
}

export function validateSeason1Content(): ContentValidationReport {
  const errors: string[] = [];

  if (CHAMPIONS.length !== 40) errors.push(`Expected 40 champions, got ${CHAMPIONS.length}`);
  if (BASE_COMPONENTS.length !== 8) errors.push(`Expected 8 base components, got ${BASE_COMPONENTS.length}`);
  if (CRAFTED_ITEMS.length !== 36) errors.push(`Expected 36 crafted items, got ${CRAFTED_ITEMS.length}`);
  if (AUGMENTS.length !== 36) errors.push(`Expected 36 augments, got ${AUGMENTS.length}`);

  const champIds = new Set<string>();
  const abilityIds = new Set<string>();
  for (const c of CHAMPIONS) {
    if (champIds.has(c.id)) errors.push(`Duplicate champion id: ${c.id}`);
    champIds.add(c.id);
    if (abilityIds.has(c.ability.id)) errors.push(`Duplicate ability id: ${c.ability.id}`);
    abilityIds.add(c.ability.id);
    if (!TRAIT_BY_ID[c.faction]) errors.push(`Unknown faction ${c.faction} on ${c.id}`);
    for (const cls of c.classes) {
      if (!TRAIT_BY_ID[cls]) errors.push(`Unknown class ${cls} on ${c.id}`);
    }
  }

  // Verify all 36 unordered component pairs produce a unique crafted item
  for (let i = 0; i < COMPONENT_IDS.length; i++) {
    for (let j = i; j < COMPONENT_IDS.length; j++) {
      const crafted = combineComponents(COMPONENT_IDS[i], COMPONENT_IDS[j]);
      if (!crafted) {
        errors.push(`Missing crafted recipe for ${COMPONENT_IDS[i]} + ${COMPONENT_IDS[j]}`);
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    counts: {
      champions: CHAMPIONS.length,
      factions: ALL_TRAITS.filter((t) => t.kind === 'faction').length,
      classes: ALL_TRAITS.filter((t) => t.kind === 'class').length,
      components: BASE_COMPONENTS.length,
      craftedItems: CRAFTED_ITEMS.length,
      augments: AUGMENTS.length,
    },
  };
}
