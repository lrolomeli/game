import {
  DUNGEONS,
  MAPS,
  MUSIC_TRACKS,
  QUESTS,
  REGIONS,
  ROLES,
  ROLE_TRIAL_QUESTS,
  SKILLS,
  SPECIES_LIST,
  THEMES,
  validateContent,
} from '@game/shared';

/** Comprueba la coherencia de todo el contenido y termina con código 1 si falla. */
const errors = validateContent();
if (errors.length > 0) {
  console.error(`Contenido inválido (${errors.length} problema${errors.length === 1 ? '' : 's'}):`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

console.log(
  [
    'Contenido válido:',
    `${Object.keys(MAPS).length} mapas`,
    `${SPECIES_LIST.length} criaturas`,
    `${Object.keys(ROLES).length} roles`,
    `${SKILLS.length} habilidades`,
    `${QUESTS.length} misiones + ${ROLE_TRIAL_QUESTS.length} pruebas de rol`,
    `${Object.keys(DUNGEONS).length} mazmorra(s)`,
    `${Object.keys(MUSIC_TRACKS).length} pistas`,
    `${Object.keys(REGIONS).length} región(es)`,
    `${Object.keys(THEMES).length} tema(s).`,
  ].join(' '),
);
