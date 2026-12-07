<script setup lang="ts">
import { ref } from 'vue';
import { ABSOLUTE_MID_LAYER, FOREST_BANDS, FOREST_LINEUP_ROWS, type PlantSpecies } from '../core';
import { GLTF_PLANTS } from '../plants/gltfManifest';
import kenneyLow from '../../docs/images/forest-catalog-kenney-1.png';
import kenneyHigh from '../../docs/images/forest-catalog-kenney-2.png';

const dialog = ref<HTMLDialogElement | null>(null);
const images = [kenneyLow, kenneyHigh];

function ranges(species: PlantSpecies): string {
  if (species === 'wildflower') return '2–3';
  const mid = ABSOLUTE_MID_LAYER.find(({ choices }) => (choices as readonly PlantSpecies[]).includes(species));
  if (mid) return `${mid.min}–${mid.max}`;
  return FOREST_BANDS.filter((band) => (band.choices as readonly PlantSpecies[]).includes(species))
    .map((band) => band.species === 'pine' ? '20+' : `${band.min}–${band.max}`).join(', ');
}
</script>

<template>
  <button type="button" class="open-lineup" @click="dialog?.showModal()">Plant lineup</button>
  <dialog ref="dialog" class="plant-lineup" aria-labelledby="plant-lineup-title">
    <header>
      <h2 id="plant-lineup-title">Forest plant lineup</h2>
      <form method="dialog"><button type="submit">Close</button></form>
    </header>
    <section>
      <h3>Kenney GLB · Absolute ranges</h3>
      <div v-for="(row, i) in FOREST_LINEUP_ROWS" :key="i" class="lineup-row">
        <img :src="images[i]" alt="" width="1350" height="420" />
        <ol>
          <li v-for="{ species } in row" :key="species">
            <strong>{{ GLTF_PLANTS[species].label }}</strong>
            <span>{{ ranges(species) }} contributions</span>
          </li>
        </ol>
      </div>
    </section>
  </dialog>
</template>

<style scoped>
.open-lineup,
.plant-lineup button {
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 6px 10px;
  background: #252f3b;
  color: var(--text);
  font: inherit;
  cursor: pointer;
}

.open-lineup {
  margin-top: 10px;
}

.plant-lineup {
  width: min(850px, calc(100% - 24px));
  max-height: 90dvh;
  box-sizing: border-box;
  padding: clamp(12px, 3vw, 24px);
  border: 1px solid var(--line);
  border-radius: 12px;
  background: #161d26;
  color: var(--text);
}

.plant-lineup::backdrop {
  background: rgb(4 8 12 / 76%);
}

header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

h2,
h3 {
  margin: 0;
}

h3 {
  margin-top: 14px;
  margin-bottom: 6px;
  font-size: 0.95rem;
}

.lineup-row + .lineup-row { margin-top: 10px; }

img {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 7px;
}

ol {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
  text-align: center;
  font-size: clamp(0.65rem, 2.4vw, 0.85rem);
}

li span {
  display: block;
  color: var(--muted);
}
</style>
