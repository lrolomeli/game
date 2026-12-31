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
};

export function getTheme(id: string): ThemeDef | undefined {
  return THEMES[id];
}
