<script setup lang="ts">
import {
  ABSOLUTE_MID_LAYER, FOREST_BANDS, FOREST_PALETTE_PRESETS, sameForestPalette,
  type ContributionCuts, type ContributionMapping, type ForestPalette, type PlantSpecies,
} from '../core';
import { GLTF_PLANTS } from '../plants/gltfManifest';

const props = defineProps<{ disabled: boolean; cuts: ContributionCuts; mode: ContributionMapping['mode'] }>();
const palette = defineModel<ForestPalette>({ required: true });
const presets = [
  ['original', 'Original'],
  ['mixed', 'Mixed Woodland'],
  ['pine', 'Pine Forest'],
  ['autumn', 'Autumn Forest'],
  ['wildflower', 'Wildflower Meadow'],
] as const;

function visibleChoices(band: typeof FOREST_BANDS[number]): readonly PlantSpecies[] {
  if (band.species === 'grass') return [];
  if (props.mode === 'absolute' && band.species === 'fern') return ABSOLUTE_MID_LAYER[0].choices;
  return band.choices;
}

function activeChoices(band: typeof FOREST_BANDS[number]): readonly PlantSpecies[] {
  const choices = visibleChoices(band);
  const enabled = palette.value[band.species].filter((species) => choices.includes(species));
  return enabled.length ? enabled : choices.slice(0, 1);
}

function toggle(band: typeof FOREST_BANDS[number], species: PlantSpecies) {
  const active = activeChoices(band);
  const next = active.includes(species) ? active.filter((choice) => choice !== species) : [...active, species];
  if (!next.length) return;
  const other = palette.value[band.species].filter((choice) => !visibleChoices(band).includes(choice));
  palette.value = { ...palette.value, [band.species]: [...other, ...next] };
}

function levelLabel(i: number): string {
  const minimum = i === 0 ? 1 : props.cuts[i - 1]! + 1;
  if (i === 3) return `Level 4 · ${minimum}+`;
  const maximum = props.cuts[i]!;
  return `Level ${i + 1} · ${minimum > maximum ? 'No counts' : minimum === maximum ? minimum : `${minimum}–${maximum}`}`;
}

function name(species: PlantSpecies) {
  return GLTF_PLANTS[species].label;
}
</script>

<template>
  <div class="forest-palette">
    <h3>Plant palette</h3>
    <div class="choices" role="group" aria-label="Forest palette presets">
      <button v-for="[preset, label] in presets" :key="preset" type="button" :disabled="disabled"
        :aria-pressed="sameForestPalette(palette, FOREST_PALETTE_PRESETS[preset])"
        @click="palette = FOREST_PALETTE_PRESETS[preset]">{{ label }}</button>
    </div>
    <details>
      <summary>Choose plants by contribution count</summary>
      <p>Keep at least one plant selected in each range.</p>
      <fieldset v-for="(band, levelIndex) in FOREST_BANDS" :key="band.species" :disabled="disabled">
        <legend>{{ levelLabel(levelIndex) }}</legend>
        <span v-if="band.species === 'grass'">Grass · wildflowers from 2 contributions</span>
        <span v-if="mode === 'absolute' && band.species === 'fern'">
          {{ ABSOLUTE_MID_LAYER[1].min }}–{{ ABSOLUTE_MID_LAYER[1].max }}: Sapling
        </span>
        <label v-for="species in visibleChoices(band)" :key="species">
          <input type="checkbox" :checked="activeChoices(band).includes(species)"
            :disabled="activeChoices(band).length === 1 && activeChoices(band).includes(species)"
            @change="toggle(band, species)" />
          {{ name(species) }}<template v-if="mode === 'absolute' && band.species === 'fern'">
            · {{ ABSOLUTE_MID_LAYER[0].min }}–{{ ABSOLUTE_MID_LAYER[0].max }}
          </template>
        </label>
      </fieldset>
    </details>
  </div>
</template>

<style scoped>
.forest-palette { margin: 12px 0; }
h3 { margin: 0 0 6px; font-size: 0.8rem; }
.choices { display: flex; flex-wrap: wrap; gap: 5px; }
button { padding: 5px 7px; border: 1px solid var(--line); border-radius: 7px; color: var(--text); background: #202934; font: inherit; cursor: pointer; }
button[aria-pressed="true"] { background: #214234; border-color: #64a985; }
details { margin-top: 8px; font-size: 0.78rem; }
summary { cursor: pointer; }
p { margin: 7px 0; color: var(--muted); }
fieldset { display: flex; flex-wrap: wrap; gap: 6px 12px; margin: 6px 0; border: 1px solid var(--line); border-radius: 7px; }
label { display: inline-flex; align-items: center; gap: 4px; }
input { accent-color: #71c594; }
</style>
