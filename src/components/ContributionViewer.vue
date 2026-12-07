<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import type { ContributionCalendar, LayoutOptions, RenderOptions } from '../core';
import type { CameraPose } from '../studio/design';
import { Viewer, type CameraPreset, type ExportRequest, type InspectResult, type ForestModel } from '../viewer/Viewer';

const props = defineProps<{
  calendar: ContributionCalendar;
  options: RenderOptions;
  layout: LayoutOptions;
  autoRotate: boolean;
}>();

const emit = defineEmits<{
  /** Fatal: the 3D view cannot run (WebGL unavailable / context lost). */
  error: [error: Error];
  /** Recoverable: the data or an option was rejected; the previous view is kept. */
  rejected: [error: Error];
  /** The real day under the pointer / last tap, or null. */
  inspect: [day: InspectResult | null];
}>();

const host = ref<HTMLDivElement | null>(null);
const viewer = shallowRef<Viewer | null>(null);

type DebugWindow = Window & { __jandikit?: Viewer };

function apply(action: () => void) {
  try {
    action();
  } catch (e) {
    emit('rejected', e as Error);
  }
}

onMounted(() => {
  if (!host.value) return;
  let v: Viewer;
  try {
    v = new Viewer(host.value, {
      options: { ...props.options },
      layout: { ...props.layout },
      onError: (e) => emit('error', e),
      onInspect: (day) => emit('inspect', day),
    });
  } catch (e) {
    emit('error', e as Error);
    return;
  }
  viewer.value = v;
  if (import.meta.env.DEV) (window as DebugWindow).__jandikit = v;
  apply(() => v.setData(props.calendar));
  v.setAutoRotate(props.autoRotate);
});

watch(
  () => props.calendar,
  (calendar) => viewer.value && apply(() => viewer.value!.setData(calendar)),
);

watch(
  () => ({ ...props.options }),
  (options) => viewer.value && apply(() => viewer.value!.setOptions(options)),
);

watch(
  () => ({ ...props.layout }),
  (layout) => viewer.value && apply(() => viewer.value!.setLayout(layout)),
);

watch(
  () => props.autoRotate,
  (on) => viewer.value?.setAutoRotate(on),
);

onBeforeUnmount(() => {
  viewer.value?.dispose();
  viewer.value = null;
  if (import.meta.env.DEV) delete (window as DebugWindow).__jandikit;
});

defineExpose({
  getCameraPose: () => viewer.value?.getCameraPose(),
  setCameraPose: (pose: CameraPose) => viewer.value?.setCameraPose(pose),
  resetCamera: () => viewer.value?.resetCamera(),
  setCameraPreset: (preset: CameraPreset) => viewer.value?.setCameraPreset(preset),
  setForestModel: (model: ForestModel) => viewer.value?.setForestModel(model),
  clearInspect: () => viewer.value?.clearInspect(),
  /** Resolves 'applied' | 'superseded'; rejects with ImageLoadError. */
  loadImage: (file: File) => (viewer.value ? viewer.value.loadImage(file) : Promise.resolve('superseded' as const)),
  clearImage: () => viewer.value?.clearImage(),
  exportPng: (request: ExportRequest) => {
    if (!viewer.value) return Promise.reject(new Error('The 3D view is not ready.'));
    return viewer.value.exportPng(request);
  },
  exportGif: (request: Parameters<Viewer['exportGif']>[0]) => {
    if (!viewer.value) return Promise.reject(new Error('The 3D view is not ready.'));
    return viewer.value.exportGif(request);
  },
  getViewportSize: () => viewer.value?.getViewportSize() ?? null,
});
</script>

<template>
  <div ref="host" class="viewer" aria-label="3D contribution surface. Hover or tap to see a day." />
</template>

<style scoped>
.viewer {
  position: absolute;
  inset: 0;
  touch-action: none;
}
</style>
