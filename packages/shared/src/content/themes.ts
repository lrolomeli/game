/**
 * Temas visuales/ambientales. Un tema agrupa tileset y paleta para que una
 * región nueva pueda cambiar colores y decoración sin tocar el motor.
 * El cliente usa `palette` para el fondo del canvas y los rótulos.
 */
export interface ThemeDef {
  id: string;
  name: string;
  description: string;
  /** Clave del tileset cargado por BootScene. */
  tileset: string;
  palette: {
    background: string;
    ground: string;
    path: string;
    accent: string;
  };
}

export const THEMES: Record<string, ThemeDef> = {
  'valle-verde': {
    id: 'valle-verde',
    name: 'Valle Verde',
    description: 'Praderas, bosques de musgo y aguas claras del valle de Villa Raíz.',
    tileset: 'tileset',
    palette: {
      background: '#17261f',
      ground: '#4f8a4a',
      path: '#d8c188',
      accent: '#f0c24f',
    },
  },
  'dungeon-infierno': {
    id: 'dungeon-infierno',
    name: 'Infierno de Raíz',
    description: 'Basalto, lava y fuego.',
    tileset: 'dungeon',
    palette: { background: '#050308', ground: '#2a1218', path: '#42202a', accent: '#ff5a1a' },
  },
  'dungeon-foso-ruta': {
    id: 'dungeon-foso-ruta',
    name: 'Foso Terroso',
    description: 'Tierra quemada y ámbar.',
    tileset: 'dungeon',
    palette: { background: '#120c08', ground: '#302218', path: '#4a3524', accent: '#e0a040' },
  },
  'dungeon-claro': {
    id: 'dungeon-claro',
    name: 'Santuario Rosa',
    description: 'Flores oscuras y luz magenta.',
    tileset: 'dungeon',
    palette: { background: '#120814', ground: '#2e1a2e', path: '#4a2a48', accent: '#ff7ac8' },
  },
  'dungeon-bosque': {
    id: 'dungeon-bosque',
    name: 'Guarida Verde',
    description: 'Raíces y musgo tóxico.',
    tileset: 'dungeon',
    palette: { background: '#08120a', ground: '#1a2a1a', path: '#2f4228', accent: '#9be27a' },
  },
  'dungeon-lago': {
    id: 'dungeon-lago',
    name: 'Sima Azul',
    description: 'Fondo abisal y corrientes.',
    tileset: 'dungeon',
    palette: { background: '#061018', ground: '#122836', path: '#1f4050', accent: '#5ad8ff' },
  },
  'dungeon-madriguera': {
    id: 'dungeon-madriguera',
    name: 'Madriguera',
    description: 'Túnel verde enfermizo.',
    tileset: 'dungeon',
    palette: { background: '#0a1008', ground: '#202818', path: '#364026', accent: '#c8d85a' },
  },
  'dungeon-cristal': {
    id: 'dungeon-cristal',
    name: 'Prisión de Cristal',
    description: 'Hielo, prismas y luz cyan.',
    tileset: 'dungeon',
    palette: { background: '#080c18', ground: '#1a2438', path: '#2c3e58', accent: '#7fe3ff' },
  },
  'dungeon-abismo': {
    id: 'dungeon-abismo',
    name: 'Abismo Violeta',
    description: 'Profundidades púrpura.',
    tileset: 'dungeon',
    palette: { background: '#0c0818', ground: '#1e1430', path: '#342454', accent: '#b07aff' },
  },
  'dungeon-corazon': {
    id: 'dungeon-corazon',
    name: 'Corazón Carmesí',
    description: 'Carne y sangre.',
    tileset: 'dungeon',
    palette: { background: '#140608', ground: '#301218', path: '#521e24', accent: '#ff4a5a' },
  },
  'dungeon-galeria': {
    id: 'dungeon-galeria',
    name: 'Galería de Obsidiana',
    description: 'Obsidiana y acero.',
    tileset: 'dungeon',
    palette: { background: '#06080c', ground: '#181c24', path: '#2a3038', accent: '#9ab0d0' },
  },
  'dungeon-trono': {
    id: 'dungeon-trono',
    name: 'Trono Sombrío',
    description: 'Sombras violetas.',
    tileset: 'dungeon',
    palette: { background: '#0a0614', ground: '#1c122c', path: '#30204a', accent: '#d08aff' },
  },
  'dungeon-foso': {
    id: 'dungeon-foso',
    name: 'Foso Antiguo',
    description: 'Ruinas y luz ámbar.',
    tileset: 'dungeon',
    palette: { background: '#100e08', ground: '#282416', path: '#423c24', accent: '#e0c060' },
  },
  'dungeon-santuario': {
    id: 'dungeon-santuario',
    name: 'Santuario del Vacío',
    description: 'Energía magenta del vacío.',
    tileset: 'dungeon',
    palette: { background: '#100618', ground: '#281430', path: '#462050', accent: '#ff6ae0' },
  },
  'costa-ambar': {
    id: 'costa-ambar',
    name: 'Costa Ámbar',
    description: 'Aguas turquesa, madera dorada y ruinas cubiertas de musgo.',
    tileset: 'tileset',
    palette: { background: '#102224', ground: '#8a7a4a', path: '#e0c078', accent: '#4fd8c8' },
  },
};

export function getTheme(id: string): ThemeDef | undefined {
  return THEMES[id];
}
