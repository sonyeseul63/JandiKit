import type { RenderOptions } from './types';

export const FOREST_COLOR_THEMES = [
  { id: 'natural', label: 'Natural', leaf: '#ffffff', bark: '#ffffff', grass: '#ffffff', shrub: '#ffffff' },
  { id: 'spring', label: 'Spring Grove', leaf: '#f2ffac', bark: '#f7dcc1', grass: '#edffb0', shrub: '#deffbb' },
  { id: 'autumn', label: 'Autumn Grove', leaf: '#ffc17a', bark: '#e2aa80', grass: '#eadb93', shrub: '#ffc98e' },
  { id: 'mist', label: 'Misty Forest', leaf: '#b7e7ee', bark: '#c2cad9', grass: '#b6dfd8', shrub: '#a9dbe4' },
] as const;

export type ForestColorTheme = typeof FOREST_COLOR_THEMES[number];

type ThemeOptions = Pick<RenderOptions, 'treeLeafTint' | 'treeBarkTint' | 'groundPlantAppearance'>;

export function forestThemeId(options: ThemeOptions): ForestColorTheme['id'] | undefined {
  return FOREST_COLOR_THEMES.find(({ leaf, bark, grass, shrub }) =>
    options.treeLeafTint.toLowerCase() === leaf && options.treeBarkTint.toLowerCase() === bark
    && options.groundPlantAppearance.grass.tint.toLowerCase() === grass
    && options.groundPlantAppearance.shrub.tint.toLowerCase() === shrub,
  )?.id;
}

export function applyForestColorTheme(options: ThemeOptions, theme: ForestColorTheme): ThemeOptions {
  return {
    treeLeafTint: theme.leaf,
    treeBarkTint: theme.bark,
    groundPlantAppearance: {
      ...options.groundPlantAppearance,
      grass: { ...options.groundPlantAppearance.grass, tint: theme.grass },
      shrub: { ...options.groundPlantAppearance.shrub, tint: theme.shrub },
    },
  };
}
