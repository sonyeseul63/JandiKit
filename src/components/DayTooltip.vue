<script setup lang="ts">
import { computed } from 'vue';
import type { InspectResult } from '../viewer/Viewer';

/** Card for the real day under the pointer (or last tapped). */
const props = defineProps<{ day: InspectResult | null }>();

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const OFFSET = 14;
const WIDTH = 200;
const HEIGHT = 86;

const style = computed(() => {
  const d = props.day;
  if (!d) return {};
  // Keep the card inside the viewport; flip to the other side near edges.
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let left = d.clientX + OFFSET;
  let top = d.clientY + OFFSET;
  if (left + WIDTH > vw - 8) left = d.clientX - OFFSET - WIDTH;
  if (top + HEIGHT > vh - 8) top = d.clientY - OFFSET - HEIGHT;
  return { left: `${Math.max(8, left)}px`, top: `${Math.max(8, top)}px` };
});

const label = computed(() => {
  const d = props.day;
  if (!d) return '';
  const n = d.count;
  return `${n === 0 ? 'No' : n.toLocaleString()} contribution${n === 1 ? '' : 's'}`;
});
</script>

<template>
  <div v-if="day" class="tip" :style="style" role="status" aria-live="polite">
    <strong>{{ label }}</strong>
    <span class="date">{{ WEEKDAYS[day.weekday] }}, {{ day.date }}</span>
    <span v-if="day.level !== undefined" class="date">Level {{ day.level }}</span>
    <span v-if="day.plant" class="note">{{ day.plant.band }} · {{ day.plant.species }}</span>
    <span v-else-if="day.surfaceSmoothed" class="note">Real value · the surface is smoothed</span>
  </div>
</template>

<style scoped>
.tip {
  position: fixed;
  z-index: 20;
  width: max-content;
  max-width: 200px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12px;
  color: var(--text);
  background: rgba(13, 17, 23, 0.92);
  border: 1px solid var(--line);
  border-radius: 8px;
  pointer-events: none;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
}

.date {
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.note {
  margin-top: 2px;
  font-size: 11px;
  color: var(--warn);
}
</style>
