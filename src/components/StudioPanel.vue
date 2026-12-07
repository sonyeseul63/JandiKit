<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  calendarStats,
  contributionCuts,
  DAY_SPACING_MAX,
  DAY_SPACING_MIN,
  LAYOUT_PRESETS,
  layoutExtent,
  layoutForPreset,
  matchLayoutPreset,
  WEEK_SPACING_MAX,
  WEEK_SPACING_MIN,
  type LayoutOptions,
  type LayoutPreset,
  HEIGHT_SCALE_MAX,
  HEIGHT_SCALE_MIN,
  IMAGE_FITS,
  SMOOTHING_MAX,
  SMOOTHING_MIN,
  FOREST_DIMENSION_CONTROLS,
  FOREST_COLOR_THEMES,
  applyForestColorTheme,
  forestThemeId,
  FOREST_DIMENSION_PRESETS,
  sameForestDimensions,
  type ForestDimensions,
  type ContributionCalendar,
  type ImageFit,
  type RenderOptions,
} from '../core';
import { AVAILABLE_MODES, RENDERERS } from '../renderers';
import ContributionPolicy from './ContributionPolicy.vue';
import type { DesignOutput } from '../studio/design';
import GitHubProfileForm from './GitHubProfileForm.vue';
import type { GitHubDateRange } from '../providers/publicProfile';
import ForestPalette from './ForestPalette.vue';
import PlantLineup from './PlantLineup.vue';
import { MAX_IMAGE_BYTES, MAX_IMAGE_DIMENSION, SUPPORTED_IMAGE_TYPES } from '../viewer/imageLoader';
import { CAMERA_PRESETS, type CameraPreset } from '../viewer/Viewer';
import { EXPORT_PRESETS, PRESET_SIZES, type ExportPreset } from '../exporter/png';

const options = defineModel<RenderOptions>('options', { required: true });
const autoRotate = defineModel<boolean>('autoRotate', { required: true });
const exportOutput = defineModel<DesignOutput>('output', { required: true });
const layout = defineModel<LayoutOptions>('layout', { required: true });

const props = defineProps<{
  calendar: ContributionCalendar | null;
  ready: boolean;
  sampleSeed: number;
  github: { login: string; busy: boolean; error: string | null } | null;
  notice: string | null;
  cameraPreset: CameraPreset;
  image: { name: string | null; error: string | null; loading: boolean };
  forest: { ready: boolean; loading: boolean; error: string | null };
  exporting: { busy: boolean; error: string | null; done: string | null };
}>();

const emit = defineEmits<{
  dismissNotice: [];
  loadGithub: [login: string, range: GitHubDateRange];
  camera: [preset: CameraPreset];
  resetSettings: [];
  pickImage: [file: File];
  removeImage: [];
  exportPng: [request: { preset: ExportPreset; transparent: boolean; forestFraming?: 'overview' | 'close' | 'readme' }];
  retryForest: [];
  exportGif: [];
  saveDesign: [];
  loadDesign: [file: File];
  exportPreset: [preset: ExportPreset];
}>();

const designFile = ref<HTMLInputElement | null>(null);
const EXPORT_LABELS: Record<ExportPreset, string> = {
  readme400: 'README · 1200×400',
  readme500: 'README · 1200×500',
  readme600: 'README · 1200×600',
  view: 'Current view (as on screen)',
  banner: `README banner · ${PRESET_SIZES.banner.width}×${PRESET_SIZES.banner.height}`,
  social: `Social card · ${PRESET_SIZES.social.width}×${PRESET_SIZES.social.height}`,
  square: `Square · ${PRESET_SIZES.square.width}×${PRESET_SIZES.square.height}`,
};

/** Mobile bottom sheet; on wide screens the panel is always open. */
const open = ref(false);

const FIT_LABELS: Record<ImageFit, string> = { stretch: 'Stretch', contain: 'Contain', cover: 'Cover' };
const CAMERA_LABELS: Record<CameraPreset, string> = { default: 'Default', top: 'Top', front: 'Front', angle: 'Angle' };

const styleOrder = ['forest', ...AVAILABLE_MODES.filter((mode) => mode !== 'forest' && mode !== 'original')] as const;
const modes = styleOrder.map((mode) => ({ mode, label: RENDERERS[mode].label }));

const activeColorTheme = computed(() => forestThemeId(options.value));
function setFlowerTint(event: Event) {
  const tint = (event.target as HTMLInputElement).value;
  options.value.groundPlantAppearance = {
    ...options.value.groundPlantAppearance,
    flower: { ...options.value.groundPlantAppearance.flower, tint },
  };
}

const forestPresets = [
  { id: 'existing', label: 'Existing' },
  { id: 'compact', label: 'Compact' },
  { id: 'dense', label: 'Dense Forest' },
] as const;

function setGrowth(key: 'seed' | 'growthHalf', event: Event) {
  const input = event.target as HTMLInputElement;
  if (input.validity.valid && Number.isFinite(input.valueAsNumber)) options.value[key] = input.valueAsNumber;
  else input.value = String(options.value[key]);
}

function setForestDimension(key: keyof ForestDimensions, event: Event) {
  const value = (event.target as HTMLInputElement).valueAsNumber;
  options.value.forest = { ...options.value.forest, [key]: value };
}

const LAYOUT_LABELS: Record<LayoutPreset | 'custom', string> = {
  original: 'Original',
  compact: 'Compact',
  square: 'Square', // closest to square the spacing limits allow ("Square-ish" in the spec)
  custom: 'Custom',
};
const weekCount = computed(() => props.calendar?.weeks.length ?? 53);
const layoutPreset = computed(() => matchLayoutPreset(layout.value, weekCount.value));
const layoutSize = computed(() => {
  const { width, depth } = layoutExtent(layout.value, weekCount.value);
  const scale = options.value.mode === 'forest' ? options.value.forest.cellSpacing : 1;
  return `${(width * scale).toFixed(1)} × ${(depth * scale).toFixed(1)}`;
});

function applyLayoutPreset(preset: LayoutPreset) {
  Object.assign(layout.value, layoutForPreset(preset, weekCount.value));
}
const forestCuts = computed(() => contributionCuts(
  props.calendar?.weeks.flatMap((week) => week.map((day) => day?.count ?? 0)) ?? [],
  options.value.mapping,
));
const stats = computed(() => (props.calendar ? calendarStats(props.calendar) : null));
const isSample = computed(() => props.calendar?.source === 'mock');
const heightLabel = computed(() => options.value.heightScale.toFixed(1));
const smoothingLabel = computed(() =>
  options.value.smoothing === 0 ? 'Off' : `${Math.round(options.value.smoothing * 100)}%`,
);
/** Points and Wireframe always show the real observed grid and use the line colour. */
const usesLineColor = computed(() => options.value.mode === 'points' || options.value.mode === 'wireframe');
const transparent = computed({
  get: () => options.value.background === 'transparent',
  set: (on: boolean) => {
    options.value.background = on ? 'transparent' : lastBackground.value;
  },
});
const lastBackground = ref(options.value.background === 'transparent' ? '#0d1117' : options.value.background);
const backgroundColor = computed({
  get: () => (options.value.background === 'transparent' ? lastBackground.value : options.value.background),
  set: (hex: string) => {
    lastBackground.value = hex;
    if (options.value.background !== 'transparent') options.value.background = hex;
  },
});

const imageAccept = SUPPORTED_IMAGE_TYPES.join(',');
const imageLimits = `PNG, JPEG or WebP · up to ${MAX_IMAGE_BYTES / 1024 / 1024} MiB, ${MAX_IMAGE_DIMENSION} px`;
const fileInput = ref<HTMLInputElement | null>(null);

function onFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = ''; // allow picking the same file again
  if (file) emit('pickImage', file);
}

function formatDateTime(iso: string | undefined): string {
  if (!iso) return 'unknown time';
  return new Date(iso).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
}
</script>

<template>
  <aside class="panel" :class="{ open }" aria-label="Studio settings">
    <header>
      <div class="title">
        <h1>JandiKit</h1>
        <p v-if="calendar && isSample" class="badge" title="Generated from a fixed seed. Not real GitHub activity.">
          Sample data · seed {{ sampleSeed }}
        </p>
        <p
          v-else-if="calendar"
          class="badge real"
          :title="`Collected ${formatDateTime(calendar.generatedAt)}. Private contributions appear only if GitHub shows them for this account.`"
        >
          GitHub data · @{{ calendar.username }}
        </p>
      </div>
      <button type="button" class="toggle" :aria-expanded="open" aria-controls="studio-body" @click="open = !open">
        {{ open ? 'Close' : 'Settings' }}
      </button>
    </header>

    <p v-if="notice" class="notice" role="alert">
      {{ notice }}
      <button type="button" aria-label="Dismiss" @click="emit('dismissNotice')">×</button>
    </p>

    <div id="studio-body" class="body">
      <GitHubProfileForm v-if="github" :initial-login="github.login" :busy="github.busy"
        :error="github.error" @load="(login, range) => emit('loadGithub', login, range)" />
      <section>
        <h2>Style</h2>
        <div class="chips three" role="radiogroup" aria-label="Style">
          <label v-for="m in modes" :key="m.mode" :class="{ on: options.mode === m.mode }">
            <input v-model="options.mode" type="radio" name="mode" :value="m.mode" :disabled="!ready" />
            {{ m.label }}
          </label>
        </div>

        <div v-if="options.mode === 'image'" class="image-box">
          <div class="row-gap">
            <button type="button" class="primary" :disabled="!ready || image.loading" @click="fileInput?.click()">
              {{ image.loading ? 'Loading…' : image.name ? 'Change image' : 'Choose image' }}
            </button>
            <button v-if="image.name" type="button" class="link" @click="emit('removeImage')">Remove</button>
          </div>
          <input ref="fileInput" class="visually-hidden" type="file" :accept="imageAccept" @change="onFile" />
          <p v-if="image.name" class="file" :title="image.name">{{ image.name }}</p>
          <p v-else class="file muted">{{ imageLimits }}. Stays on this device.</p>
          <div class="chips three small" role="radiogroup" aria-label="Image fit">
            <label v-for="fit in IMAGE_FITS" :key="fit" :class="{ on: options.imageFit === fit }">
              <input v-model="options.imageFit" type="radio" name="fit" :value="fit" />
              {{ FIT_LABELS[fit] }}
            </label>
          </div>
          <p v-if="image.error" class="error" role="alert">{{ image.error }}</p>
        </div>
      </section>

      <section v-if="options.mode === 'forest'">
        <h2>Forest models</h2>
        <PlantLineup />
        <p v-if="forest.loading" class="hint" role="status">Loading Kenney models…</p>
        <p v-if="forest.error" class="error" role="alert">{{ forest.error }}</p>
        <button v-if="forest.error" type="button" class="link" @click="emit('retryForest')">Retry models</button>
        <p class="hint">Hover or tap a plant or the ground to see its contribution count.</p>
        <ForestPalette v-model="options.forestPalette" :cuts="forestCuts" :mode="options.mapping.mode" :disabled="!ready || forest.loading" />
        <div class="chips three" role="group" aria-label="Comparison PNG">
          <button type="button" :disabled="!ready || !forest.ready || exporting.busy" @click="emit('exportPng', { preset: 'social', transparent: false, forestFraming: 'overview' })">Overview PNG</button>
          <button type="button" :disabled="!ready || !forest.ready || exporting.busy" @click="emit('exportPng', { preset: 'social', transparent: false, forestFraming: 'close' })">Close-up PNG</button>
          <button type="button" :disabled="!ready || !forest.ready || exporting.busy" @click="emit('exportPng', { preset: exportOutput.preset.startsWith('readme') ? exportOutput.preset : 'readme400', transparent: true, forestFraming: 'readme' })">README PNG</button>
        </div>
      </section>
      <section v-else-if="options.mode !== 'original'">
        <h2>Shape</h2>
        <template v-if="!usesLineColor">
          <div class="chips two small" role="radiogroup" aria-label="Surface expression">
            <label :class="{ on: options.expression === 'data' }">
              <input v-model="options.expression" type="radio" name="expression" value="data" />
              Data
            </label>
            <label :class="{ on: options.expression === 'art' }">
              <input v-model="options.expression" type="radio" name="expression" value="art" />
              Art
            </label>
          </div>
          <label v-if="options.expression === 'art'" class="slider">
            <span class="row"><span>Style strength</span><output>{{ Math.round(options.styleStrength * 100) }}%</output></span>
            <input v-model.number="options.styleStrength" type="range" min="0" max="1" step="0.05" :disabled="!ready" />
            <span class="hint">Decorative waves can appear on days with zero contributions. Inspect a day for its count.</span>
          </label>
        </template>
        <label class="slider">
          <span class="row"><span>{{ !usesLineColor && options.expression === 'art' ? 'Data height' : 'Height' }}</span><output>{{ heightLabel }}</output></span>
          <input
            v-model.number="options.heightScale"
            type="range"
            :min="HEIGHT_SCALE_MIN"
            :max="HEIGHT_SCALE_MAX"
            step="0.1"
            :disabled="!ready"
          />
        </label>
        <label class="slider">
          <span class="row"><span>Smoothing</span><output>{{ smoothingLabel }}</output></span>
          <input
            v-model.number="options.smoothing"
            type="range"
            :min="SMOOTHING_MIN"
            :max="SMOOTHING_MAX"
            step="0.05"
            :disabled="!ready"
          />
          <span v-if="usesLineColor" class="hint">Points and Wireframe always show the real grid.</span>
          <span v-else-if="options.smoothing > 0" class="hint">
            Display only. Real counts are unchanged; hover a spot to see its real value.
          </span>
        </label>
      </section>

      <section v-if="options.mode === 'forest'">
        <h2>Forest proportions</h2>
        <ContributionPolicy v-model="options.mapping" />
        <details>
          <summary>Growth and lighting</summary>
          <label class="slider">Seed
            <input :value="options.seed" @change="setGrowth('seed', $event)" type="number" min="0" max="4294967295" step="1" />
          </label>
          <label class="slider">Half-growth after 20 contributions
            <input :value="options.growthHalf" @change="setGrowth('growthHalf', $event)" type="number" min="0.01" max="500" step="any" />
          </label>
          <label class="slider">Light intensity · {{ Number(options.lightScale).toFixed(2) }}×
            <input v-model.number="options.lightScale" type="range" min="0.25" max="2" step="0.05" />
          </label>
          <label class="row">
            <span>Soil color</span><input :value="options.soilColor" type="color" @change="options.soilColor = ($event.target as HTMLInputElement).value" />
          </label>
          <label class="check"><input v-model="options.forestFloor" type="checkbox" /> Forest floor</label>
        </details>
        <details open>
          <summary>Plant colors and finish</summary>
          <div class="chips two" role="group" aria-label="Forest color theme">
            <button v-for="theme in FOREST_COLOR_THEMES" :key="theme.id" type="button"
              :class="{ on: activeColorTheme === theme.id }" :aria-pressed="activeColorTheme === theme.id"
              @click="Object.assign(options, applyForestColorTheme(options, theme))">{{ theme.label }}</button>
          </div>
          <p v-if="!activeColorTheme" class="hint">Saved custom colors</p>
          <label class="row">
            <span>Flower tint</span>
            <input type="color" :value="options.groundPlantAppearance.flower.tint" @change="setFlowerTint" />
          </label>
          <label class="slider">
            <span class="row"><span>Plant finish</span><output>{{ options.plantFinish?.toFixed(2) ?? 'Saved' }}</output></span>
            <input type="range" min="0.15" max="1" step="0.01" :value="options.plantFinish ?? options.treeRoughness"
              @input="options.plantFinish = ($event.target as HTMLInputElement).valueAsNumber" />
            <span class="hint">Glossy to matte for all plants.</span>
          </label>
        </details>
        <div class="chips three" role="group" aria-label="Forest proportions presets">
          <button v-for="preset in forestPresets" :key="preset.id"
            type="button" :disabled="!ready"
            :class="{ on: sameForestDimensions(options.forest, FOREST_DIMENSION_PRESETS[preset.id]) }"
            :aria-pressed="sameForestDimensions(options.forest, FOREST_DIMENSION_PRESETS[preset.id])"
            @click="options.forest = { ...FOREST_DIMENSION_PRESETS[preset.id] }"
          >{{ preset.label }}</button>
        </div>
        <label v-for="control in FOREST_DIMENSION_CONTROLS" :key="control.key" class="slider">
          <span class="row"><span>{{ control.label }}</span><output>{{ options.forest[control.key].toFixed(2) }}×</output></span>
          <input type="range" :min="control.min" :max="control.max" step="0.05"
            :value="options.forest[control.key]" :disabled="!ready" @change="setForestDimension(control.key, $event)" />
          <span v-if="control.key === 'grassDensity'" class="hint">Grass and wildflower density on Level 1 days.</span>
        </label>
      </section>

      <section>
        <h2>Layout</h2>
        <div class="chips four" role="group" aria-label="Layout preset">
          <button
            v-for="p in LAYOUT_PRESETS"
            :key="p"
            type="button"
            :class="{ on: layoutPreset === p }"
            :disabled="!ready"
            @click="applyLayoutPreset(p)"
          >
            {{ LAYOUT_LABELS[p] }}
          </button>
          <span class="chip-static" :class="{ on: layoutPreset === 'custom' }" aria-hidden="true">Custom</span>
        </div>
        <label class="slider">
          <span class="row"><span>Width · weeks</span><output>{{ layout.weekSpacing.toFixed(2) }}</output></span>
          <input
            v-model.number="layout.weekSpacing"
            type="range"
            :min="WEEK_SPACING_MIN"
            :max="WEEK_SPACING_MAX"
            step="0.05"
            :disabled="!ready"
          />
        </label>
        <label class="slider">
          <span class="row"><span>Depth · weekdays</span><output>{{ layout.daySpacing.toFixed(2) }}</output></span>
          <input
            v-model.number="layout.daySpacing"
            type="range"
            :min="DAY_SPACING_MIN"
            :max="DAY_SPACING_MAX"
            step="0.05"
            :disabled="!ready"
          />
          <span class="hint">Spacing only: every day stays, in order ({{ layoutSize }}).</span>
        </label>
      </section>

      <section>
        <h2>Colour</h2>
        <label class="color-row">
          <input v-model="options.color" type="color" :disabled="!ready" />
          <span>Points &amp; lines</span>
          <span v-if="!usesLineColor" class="hint inline">used by Points and Wireframe</span>
        </label>
        <div class="color-row">
          <input v-model="backgroundColor" type="color" aria-label="Background colour" :disabled="!ready || transparent" />
          <span>Background</span>
          <label class="check">
            <input v-model="transparent" type="checkbox" :disabled="!ready" />
            Transparent
          </label>
        </div>
      </section>

      <section>
        <h2>Camera</h2>
        <div class="chips four" role="group" aria-label="Camera view">
          <button
            v-for="p in CAMERA_PRESETS"
            :key="p"
            type="button"
            :class="{ on: cameraPreset === p }"
            :disabled="!ready"
            @click="emit('camera', p)"
          >
            {{ CAMERA_LABELS[p] }}
          </button>
        </div>
        <label class="check">
          <input v-model="autoRotate" type="checkbox" :disabled="!ready" />
          Auto-rotate
        </label>
      </section>

      <section>
        <h2>Export</h2>
        <select :value="exportOutput.preset" class="select" aria-label="Output size" :disabled="!ready"
          @change="emit('exportPreset', ($event.target as HTMLSelectElement).value as ExportPreset)">
          <option v-for="p in EXPORT_PRESETS" :key="p" :value="p">{{ EXPORT_LABELS[p] }}</option>
        </select>
        <p class="hint">
          {{ exportOutput.preset === 'view' ? 'Current view.' : exportOutput.preset.startsWith('readme') ? 'Fixed README framing.' : 'Current angle, fitted to the whole calendar.' }}
        </p>
        <div class="row-gap">
          <button
            type="button"
            class="primary"
            :disabled="!ready || exporting.busy || (options.mode === 'forest' && !forest.ready)"
            @click="emit('exportPng', { preset: exportOutput.preset, transparent: exportOutput.transparent })" 
          >
            {{ exporting.busy ? 'Saving…' : 'Download PNG' }}
          </button>
          <label class="check">
            <input v-model="exportOutput.transparent" type="checkbox" :disabled="!ready" />
            Transparent
          </label>
        </div>
        <div v-if="options.mode === 'forest'" class="row-gap">
          <select v-model="exportOutput.motion" class="select" aria-label="GIF camera motion" :disabled="exporting.busy">
            <option value="orbit">360° orbit</option>
            <option value="swing">Side-to-side</option>
          </select>
          <button type="button" class="primary" :disabled="!ready || exporting.busy || !forest.ready" @click="emit('exportGif')">Download GIF</button>
        </div>
        <div class="row-gap">
          <button type="button" class="link" :disabled="!ready || exporting.busy" @click="emit('saveDesign')">Save design JSON</button>
          <button type="button" class="link" :disabled="!ready || exporting.busy" @click="designFile?.click()">Load design JSON</button>
          <input ref="designFile" class="visually-hidden" type="file" accept=".json,application/json"
            @change="(event) => { const input = event.target as HTMLInputElement; const file = input.files?.[0]; if (file) emit('loadDesign', file); input.value = ''; }" />
        </div>
        <p v-if="options.mode === 'image' && image.name" class="hint warn">
          The PNG will include your image. Check you are happy to share it before posting.
        </p>
        <p v-if="exporting.error" class="error" role="alert">{{ exporting.error }}</p>
        <p v-else-if="exporting.done" class="hint" role="status">Saved {{ exporting.done }}</p>
      </section>

      <details v-if="calendar && stats" class="stats" open>
        <summary>Data</summary>
        <dl>
          <div v-if="!isSample"><dt>Updated</dt><dd>{{ formatDateTime(calendar.generatedAt) }}</dd></div>
          <div><dt>Range</dt><dd>{{ calendar.from }} → {{ calendar.to }}</dd></div>
          <div><dt>Weeks</dt><dd>{{ stats.weeks }}</dd></div>
          <div><dt>Days with data</dt><dd>{{ stats.observedDays }}</dd></div>
          <div v-if="stats.missingDays > 0" title="Grid cells outside the date range. They are left out, not drawn as 0.">
            <dt>Days without data</dt><dd>{{ stats.missingDays }}</dd>
          </div>
          <div><dt>Total</dt><dd>{{ stats.total.toLocaleString() }}</dd></div>
          <div><dt>Busiest day</dt><dd>{{ stats.maxCount }}</dd></div>
        </dl>
      </details>

      <footer>
        <p class="help">Drag to orbit · scroll or pinch to zoom · hover or tap a day</p>
        <button type="button" class="link" @click="emit('resetSettings')">Reset settings</button>
      </footer>
    </div>
  </aside>
</template>

<style scoped>
.panel {
  position: absolute;
  top: 16px;
  left: 16px;
  z-index: 10;
  width: 272px;
  max-height: calc(100% - 32px);
  display: flex;
  flex-direction: column;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 12px;
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}

header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  padding: 14px 16px 10px;
}

h1 {
  margin: 0;
  font-size: 18px;
  font-weight: 650;
  letter-spacing: -0.01em;
}

.badge {
  display: inline-block;
  margin: 6px 0 0;
  padding: 2px 8px;
  font-size: 11px;
  color: var(--warn);
  border: 1px solid color-mix(in srgb, var(--warn) 45%, transparent);
  border-radius: 999px;
}

.badge.real {
  color: var(--accent);
  border-color: color-mix(in srgb, var(--accent) 45%, transparent);
}

.toggle {
  display: none;
}

.body {
  overflow-y: auto;
  padding: 0 16px 14px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

h2,
summary {
  margin: 0;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--muted);
}

summary {
  cursor: pointer;
  margin-bottom: 6px;
}

.chips {
  display: grid;
  gap: 6px;
}

.chips.two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.chips.three {
  grid-template-columns: repeat(3, 1fr);
}

.chips.four {
  grid-template-columns: repeat(4, 1fr);
}

.chips label,
.chips button {
  position: relative;
  padding: 7px 2px;
  text-align: center;
  font: inherit;
  font-size: 12px;
  color: var(--muted);
  background: transparent;
  border: 1px solid var(--line);
  border-radius: 8px;
  cursor: pointer;
}

.chips.small label {
  padding: 4px 2px;
  font-size: 11px;
}

.chips .chip-static {
  padding: 7px 2px;
  text-align: center;
  font-size: 12px;
  color: var(--muted);
  border: 1px dashed var(--line);
  border-radius: 8px;
}

.chips .chip-static.on {
  color: var(--text);
  border-style: solid;
  background: var(--accent-soft);
}

.chips label:hover,
.chips button:hover {
  color: var(--text);
}

.chips .on {
  color: var(--text);
  background: var(--accent-soft);
  border-color: color-mix(in srgb, var(--accent) 55%, transparent);
}

.chips label:has(input:focus-visible) {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.chips input {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}

.image-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px;
  border: 1px dashed var(--line);
  border-radius: 8px;
}

.row-gap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.primary {
  flex: 1;
  padding: 7px;
  font: inherit;
  font-size: 12px;
  color: var(--text);
  background: var(--accent-soft);
  border: 1px solid color-mix(in srgb, var(--accent) 55%, transparent);
  border-radius: 8px;
  cursor: pointer;
}

.link {
  padding: 0;
  font: inherit;
  font-size: 12px;
  color: var(--muted);
  background: none;
  border: 0;
  text-decoration: underline;
  cursor: pointer;
}

.file {
  margin: 0;
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.file.muted,
.hint {
  color: var(--muted);
}

.hint {
  margin-top: 4px;
  font-size: 11px;
}

.hint.warn {
  color: var(--warn);
}

.select {
  width: 100%;
  padding: 7px 8px;
  font: inherit;
  font-size: 12px;
  color: var(--text);
  background: rgba(13, 17, 23, 0.6);
  border: 1px solid var(--line);
  border-radius: 8px;
}

.hint.inline {
  margin: 0 0 0 auto;
}

.error {
  margin: 0;
  font-size: 11px;
  color: #ff7b72;
}

.slider {
  display: flex;
  flex-direction: column;
}

.row {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--muted);
  margin-bottom: 4px;
}

.row output {
  color: var(--text);
  font-variant-numeric: tabular-nums;
}

input[type='range'] {
  width: 100%;
  accent-color: var(--accent);
}

.color-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}

input[type='color'] {
  width: 28px;
  height: 22px;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: none;
  cursor: pointer;
}

.check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  margin-left: auto;
  cursor: pointer;
}

section > .check {
  margin-left: 0;
}

input[type='checkbox'] {
  accent-color: var(--accent);
}

.stats dl {
  margin: 0;
  display: grid;
  gap: 4px;
  font-size: 12px;
}

.stats dl div {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}

.stats dt {
  color: var(--muted);
}

.stats dd {
  margin: 0;
  font-variant-numeric: tabular-nums;
}

footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.help {
  margin: 0;
  font-size: 11px;
  color: var(--muted);
}

footer .link {
  font-size: 11px;
  white-space: nowrap;
}

.notice {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  margin: 0 16px 10px;
  padding: 8px 10px;
  font-size: 12px;
  background: color-mix(in srgb, var(--warn) 18%, transparent);
  border: 1px solid color-mix(in srgb, var(--warn) 45%, transparent);
  border-radius: 8px;
}

.notice button {
  margin-left: auto;
  padding: 0 4px;
  font: inherit;
  color: var(--muted);
  background: none;
  border: 0;
  cursor: pointer;
}

input:disabled,
button:disabled,
label:has(input:disabled) {
  opacity: 0.45;
  cursor: not-allowed;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

/* Phones: a bottom sheet that starts collapsed so the 3D view has the screen. */
@media (max-width: 640px) {
  .panel {
    top: auto;
    left: 0;
    right: 0;
    bottom: 0;
    width: auto;
    max-height: 62%;
    border-radius: 14px 14px 0 0;
    border-bottom: 0;
    padding-bottom: env(safe-area-inset-bottom);
  }

  header {
    align-items: center;
    padding: 10px 16px;
  }

  .title {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .badge {
    margin: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .toggle {
    display: block;
    flex: none;
    min-height: 36px;
    padding: 6px 14px;
    font: inherit;
    font-size: 13px;
    color: var(--text);
    background: var(--accent-soft);
    border: 1px solid color-mix(in srgb, var(--accent) 55%, transparent);
    border-radius: 999px;
    cursor: pointer;
  }

  .panel:not(.open) .body {
    display: none;
  }

  .chips label,
  .chips button {
    padding: 10px 2px;
  }

  input[type='range'] {
    height: 28px;
  }
}
</style>
