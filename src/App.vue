<script setup lang="ts">
import { nextTick, onMounted, reactive, ref, watch } from 'vue';
import ContributionViewer from './components/ContributionViewer.vue';
import DayTooltip from './components/DayTooltip.vue';
import StudioPanel from './components/StudioPanel.vue';
import { CalendarValidationError, type ContributionCalendar } from './core';
import { isSamplePreset, loadSamplePreset, SAMPLE_SEED, type SamplePreset } from './providers/mock';
import { recentGitHubRange, type GitHubDateRange } from './providers/publicProfile';
import { loadPublishedCalendar, PUBLISHED_DATA_PATH } from './providers/published';
import { defaultSettings, loadSettings, saveSettings, STUDIO_START_MODE } from './studio/settings';
import { DEFAULT_DESIGN_OUTPUT, outputWithPreset, parseRenderDesign, type RenderDesign } from './studio/design';
import type { CameraPreset, InspectResult } from './viewer/Viewer';
import { exportFileName, resolveExportSize, type ExportPreset } from './exporter/png';

type DataState =
  | { kind: 'loading' }
  | { kind: 'ready'; calendar: ContributionCalendar }
  | { kind: 'empty'; message: string }
  | { kind: 'invalid'; message: string };

/**
 * Data source, in order:
 *  1. dev only: ?sample=<preset> forces a sample shape (edge-case testing)
 *  2. dev only: an optional VITE_LOCAL_GITHUB_LOGIN reads the public GitHub profile
 *  3. published GitHub data at data/contributions.json (written by `npm run fetch:data`)
 *  4. otherwise the clearly labelled sample
 */
function forcedPreset(): SamplePreset | null {
  if (!import.meta.env.DEV) return null;
  const name = new URLSearchParams(window.location.search).get('sample');
  return name && isSamplePreset(name) ? name : null;
}

function toState(load: () => ContributionCalendar): DataState {
  try {
    return { kind: 'ready', calendar: load() };
  } catch (e) {
    const message = (e as Error).message;
    if (e instanceof CalendarValidationError && e.code === 'empty') return { kind: 'empty', message };
    return { kind: 'invalid', message };
  }
}

const data = ref<DataState>({ kind: 'loading' });
const localGitHub = import.meta.env.DEV ? reactive({
  login: (import.meta.env.VITE_LOCAL_GITHUB_LOGIN ?? '') as string,
  busy: false,
  error: null as string | null,
}) : null;

async function loadGitHub(login: string, range: GitHubDateRange) {
  if (!import.meta.env.DEV || !localGitHub || localGitHub.busy) return;
  localGitHub.busy = true;
  localGitHub.error = null;
  try {
    const { loadLocalGitHubProfile } = await import('./providers/publicProfile');
    const profile = await loadLocalGitHubProfile(import.meta.env.BASE_URL, login, range);
    data.value = { kind: 'ready', calendar: profile };
  } catch (error) {
    const message = (error as Error).message;
    localGitHub.error = message;
    if (data.value.kind !== 'ready') data.value = { kind: 'invalid', message };
  } finally {
    localGitHub.busy = false;
  }
}


onMounted(async () => {
  const preset = forcedPreset();
  if (preset) {
    data.value = toState(() => loadSamplePreset(preset));
    return;
  }
  try {
    if (localGitHub?.login) {
      await loadGitHub(localGitHub.login, recentGitHubRange());
      return;
    }
    const published = await loadPublishedCalendar(`${import.meta.env.BASE_URL}${PUBLISHED_DATA_PATH}`);
    if (localGitHub?.busy || data.value.kind !== 'loading') return;
    data.value = published ? { kind: 'ready', calendar: published } : toState(() => loadSamplePreset('year'));
  } catch (e) {
    // Broken published data is an error to show, never silently replaced by the sample.
    data.value = toState(() => {
      throw e;
    });
  }
});

/* Studio settings: remembered in this browser only (validated on load). */
function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
const storage = browserStorage();
const saved = loadSettings(storage);
const options = reactive<typeof saved.options>({ ...saved.options, mode: STUDIO_START_MODE });
const layout = reactive(saved.layout);
const autoRotate = ref(saved.autoRotate);
watch([() => ({ ...options }), () => ({ ...layout }), autoRotate], () =>
  saveSettings(storage, { version: 2, options: { ...options }, layout: { ...layout }, autoRotate: autoRotate.value }),
);

function resetSettings() {
  const d = defaultSettings();
  Object.assign(options, d.options);
  Object.assign(layout, d.layout);
  autoRotate.value = d.autoRotate;
  setCamera('default');
}

const viewerRef = ref<InstanceType<typeof ContributionViewer> | null>(null);
const fatal = ref<Error | null>(null);
const notice = ref<string | null>(null);
const inspected = ref<InspectResult | null>(null);
const cameraPreset = ref<CameraPreset>('default');
const forest = reactive({ ready: false, loading: false, error: null as string | null });

async function loadForestModels() {
  const viewer = viewerRef.value;
  if (!viewer || forest.loading || forest.ready) return;
  forest.loading = true;
  forest.error = null;
  try {
    await viewer.setForestModel('kenney');
    if (viewer === viewerRef.value) forest.ready = true;
  } catch (error) {
    if (viewer === viewerRef.value) forest.error = (error as Error).message;
  } finally {
    forest.loading = false;
  }
}

function setCamera(preset: CameraPreset) {
  cameraPreset.value = preset;
  viewerRef.value?.setCameraPreset(preset);
}

watch(viewerRef, () => { forest.ready = false; });
watch([viewerRef, () => options.mode], ([viewer, mode]) => {
  if (viewer && mode === 'forest') void loadForestModels();
}, { flush: 'post' });

/* Image mode — the file is decoded locally and never uploaded anywhere. */
const image = reactive({ name: null as string | null, error: null as string | null, loading: false });

async function pickImage(file: File) {
  if (!viewerRef.value) return;
  image.error = null;
  image.loading = true;
  try {
    const outcome = await viewerRef.value.loadImage(file);
    if (outcome === 'applied') image.name = file.name;
  } catch (e) {
    image.error = (e as Error).message;
  } finally {
    image.loading = false;
  }
}

/* PNG export: rendered and encoded locally, then saved through a short-lived object URL. */
const output = ref({ ...DEFAULT_DESIGN_OUTPUT });
let restoredSize = false;

function exportSize(preset: ExportPreset, viewport: Parameters<typeof resolveExportSize>[1], max = 4096) {
  if (!restoredSize || preset !== output.value.preset) return resolveExportSize(preset, viewport, max);
  const { width, height } = output.value;
  const scale = Math.min(1, max / width, max / height);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
function chooseExportPreset(preset: ExportPreset) {
  restoredSize = false;
  output.value = outputWithPreset(output.value, preset);
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function saveDesign() {
  const viewport = viewerRef.value?.getViewportSize();
  const size = viewport ? exportSize(output.value.preset, viewport, output.value.format === 'gif' ? 800 : 4096) : output.value;
  const design: RenderDesign = {
    schemaVersion: 1, rendererVersion: 'forest-policy-v1', growthVersion: 'soft-v1',
    studio: { version: 2, options: { ...options }, layout: { ...layout }, autoRotate: autoRotate.value },
    forestModel: 'kenney', camera: viewerRef.value?.getCameraPose() ?? null,
    output: { ...output.value, width: size.width, height: size.height },
  };
  download(new Blob([JSON.stringify(design, null, 2)], { type: 'application/json' }), 'jandikit-design.json');
}

async function loadDesign(file: File) {
  notice.value = null;
  try {
    const design = parseRenderDesign(JSON.parse(await file.text()));
    if (design.studio.options.mode === 'forest' && design.forestModel !== 'kenney') {
      throw new Error('This Forest design uses the legacy plant source. Studio supports Kenney designs.');
    }
    Object.assign(options, design.studio.options);
    Object.assign(layout, design.studio.layout);
    autoRotate.value = design.studio.autoRotate;
    output.value = design.output;
    restoredSize = true;
    await nextTick();
    if (options.mode === 'forest') await loadForestModels();
    if (design.camera) viewerRef.value?.setCameraPose(design.camera);
  } catch (error) {
    notice.value = (error as Error).message;
  }
}

const exporting = reactive({ busy: false, error: null as string | null, done: null as string | null });

async function exportPng(request: { preset: ExportPreset; transparent: boolean; forestFraming?: 'overview' | 'close' | 'readme' }) {
  const viewer = viewerRef.value;
  const viewport = viewer?.getViewportSize();
  if (!viewer || !viewport || data.value.kind !== 'ready' || (options.mode === 'forest' && !forest.ready)) return;
  exporting.busy = true;
  exporting.error = null;
  exporting.done = null;
  try {
    const size = request.forestFraming === 'overview' ? { width: 1200, height: 720 } : exportSize(request.preset, viewport);
    const result = await viewer.exportPng({
      ...size,
      framing: request.preset === 'view' ? 'current' : 'fit',
      transparent: request.transparent,
      forestFraming: request.forestFraming ?? (request.preset.startsWith('readme') ? 'readme' : undefined),
    });
    const calendar = data.value.calendar;
    const baseName = exportFileName({
      username: calendar.username,
      sample: calendar.source === 'mock',
      mode: options.mode,
      date: new Date(),
    });
    const name = request.forestFraming
      ? baseName.replace(/\.png$/, `-kenney-${request.forestFraming}.png`)
      : baseName;
    output.value = { ...outputWithPreset(output.value, request.preset), ...size, transparent: request.transparent, format: 'png' };
    download(result.blob, name);
    exporting.done = `${name} (${result.width}×${result.height})`;
  } catch (e) {
    exporting.error = (e as Error).message;
  } finally {
    exporting.busy = false;
  }
}

async function exportGif() {
  const viewer = viewerRef.value;
  const viewport = viewer?.getViewportSize();
  if (!viewer || !viewport || options.mode !== 'forest' || !forest.ready || exporting.busy) return;
  exporting.busy = true;
  exporting.done = null;
  exporting.error = null;
  try {
    const size = exportSize(output.value.preset, viewport, 800);
    const result = await viewer.exportGif({ ...output.value, ...size });
    const name = `jandikit-forest-${output.value.motion}.gif`;
    download(result.blob, name);
    output.value = { ...output.value, ...size, format: 'gif' };
    exporting.done = `${name} (${result.width}×${result.height})`;
  } catch (error) {
    exporting.error = (error as Error).message;
  } finally {
    exporting.busy = false;
  }
}

function removeImage() {
  viewerRef.value?.clearImage();
  image.name = null;
  image.error = null;
}
</script>

<template>
  <main class="stage">
    <ContributionViewer
      v-if="data.kind === 'ready' && !fatal"
      v-show="options.mode !== 'forest' || forest.ready" 
      ref="viewerRef"
      :calendar="data.calendar"
      :options="options"
      :layout="layout"
      :auto-rotate="autoRotate"
      @error="fatal = $event"
      @rejected="notice = $event.message"
      @inspect="inspected = $event"
    />
    <div v-else-if="fatal" class="message" role="alert">
      <h2>Can't show the 3D view</h2>
      <p>{{ fatal.message }}</p>
      <p class="hint">JandiKit needs WebGL. Try another browser, or turn on hardware acceleration.</p>
    </div>
    <div v-else-if="data.kind === 'loading'" class="message" role="status">
      <p class="hint">Loading contributions…</p>
    </div>
    <div v-else-if="data.kind === 'empty'" class="message" role="status">
      <h2>No contributions to show</h2>
      <p>{{ data.message }}</p>
      <p class="hint">Pick a date range that has at least one day of data.</p>
    </div>
    <div v-else-if="data.kind === 'invalid'" class="message" role="alert">
      <h2>This contribution data can't be used</h2>
      <p>{{ data.message }}</p>
      <p class="hint">Nothing was drawn, so missing or broken data isn't shown as zero.</p>
    </div>

    <StudioPanel
      v-model:options="options"
      v-model:auto-rotate="autoRotate"
      v-model:layout="layout"
      v-model:output="output"
      @export-preset="chooseExportPreset"
      @export-gif="exportGif"
      @save-design="saveDesign"
      @load-design="loadDesign"
      :calendar="data.kind === 'ready' ? data.calendar : null"
      :ready="data.kind === 'ready' && !fatal"
      :sample-seed="SAMPLE_SEED"
      :notice="notice"
      :camera-preset="cameraPreset"
      :image="image"
      :exporting="exporting"
      :forest="forest"
      :github="localGitHub"
      @load-github="loadGitHub"
      @retry-forest="loadForestModels"
      @dismiss-notice="notice = null"
      @camera="setCamera"
      @reset-settings="resetSettings"
      @pick-image="pickImage"
      @remove-image="removeImage"
      @export-png="exportPng"
    />

    <DayTooltip :day="inspected" />
  </main>
</template>

<style scoped>
.stage {
  position: fixed;
  inset: 0;
  overflow: hidden;
}

.message {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  text-align: center;
  padding: 16px;
  max-width: 520px;
  margin: 0 auto;
}

.message h2 {
  margin: 0 0 8px;
}

.message .hint {
  color: var(--muted);
}
</style>
