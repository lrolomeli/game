import type { CreatureRole, CreatureType, SpeciesDef, SpeciesId } from '../../types';
import { BRASITA } from './brasita';
import { BURBUJIN } from './burbujin';
import { CHARQUITO } from './charquito';
import { CHISPIN } from './chispin';
import { ESPINILLO } from './espinillo';
import { HOJAVERDE } from './hojaverde';
import { MUSGOLIN } from './musgolin';

export { BASE_SKILL } from './base';

/**
 * Registro de criaturas. El orden de `SPECIES_LIST` importa: el compañero
 * inicial aleatorio se sortea con `Math.floor(rng() * SPECIES_LIST.length)`.
 * Añadir una criatura = crear su archivo y añadirlo a esta lista.
 */
export const SPECIES_LIST: readonly SpeciesDef[] = [
  BRASITA,
  HOJAVERDE,
  CHARQUITO,
  MUSGOLIN,
  ESPINILLO,
  CHISPIN,
  BURBUJIN,
];

export const SPECIES: Record<SpeciesId, SpeciesDef> = Object.fromEntries(
  SPECIES_LIST.map((species) => [species.id, species]),
) as Record<SpeciesId, SpeciesDef>;

export const SPECIES_IDS: readonly SpeciesId[] = SPECIES_LIST.map((species) => species.id);

export function getSpecies(id: SpeciesId): SpeciesDef {
  return SPECIES[id];
}

export const TYPE_LABEL: Record<CreatureType, string> = {
  fire: 'Fuego',
  grass: 'Planta',
  water: 'Agua',
};

export const ROLE_LABEL: Record<CreatureRole, string> = {
  attack: 'Ataque',
  heal: 'Curación',
  shield: 'Escudo',
};
