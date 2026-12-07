<script setup lang="ts">
import { ref, watch } from 'vue';
import { validCustomCuts, type ContributionMapping, type ContributionCuts } from '../core';

const mapping = defineModel<ContributionMapping>({ required: true });
const message = ref('');
const draft = ref<number[]>([...mapping.value.cuts]);
watch(() => mapping.value.cuts, (cuts) => { draft.value = [...cuts]; });
function applyCustom() {
  if (!validCustomCuts(draft.value)) {
    message.value = 'Enter three increasing positive integers.';
    return;
  }
  mapping.value = { mode: 'custom', cuts: [...draft.value] as unknown as ContributionCuts };
  message.value = '';
}
function select(mode: string) {
  message.value = '';
  if (mode === 'custom') {
    draft.value = [...mapping.value.cuts];
    applyCustom();
  } else if (mode === 'adaptive' || mode === 'absolute') {
    mapping.value = { ...mapping.value, mode };
  }
}
</script>

<template>
  <fieldset class="mapping">
    <legend>Contribution mapping</legend>
    <select aria-label="Contribution mapping" :value="mapping.mode" @change="select(($event.target as HTMLSelectElement).value)">
      <option value="adaptive">Adaptive</option>
      <option value="absolute">Absolute</option>
      <option value="custom">Custom</option>
    </select>
    <ul class="mapping-help">
      <li><strong>Adaptive</strong> groups active days by this account’s contribution distribution in the selected period. The same count can fall into a different level for another account or period.</li>
      <li><strong>Absolute</strong> always uses the same ranges: 1–3, 4–9, 10–19, and 20+ contributions.</li>
      <li>Zero contributions always stays at Level 0.</li>
    </ul>
    <form v-if="mapping.mode === 'custom'" @submit.prevent="applyCustom">
      <label v-for="(_, i) in draft" :key="i">Level {{ i + 1 }} max
        <input v-model.number="draft[i]" type="number" min="1" step="1" required />
      </label>
      <button type="submit">Apply</button>
    </form>
    <p v-if="message" role="alert">{{ message }}</p>
  </fieldset>
</template>

<style scoped>
.mapping { margin: 12px 0; padding: 8px; border: 1px solid var(--line); border-radius: 8px; }
legend, label { font-size: .75rem; }
select, input, button { width: 100%; min-width: 0; padding: 5px; color: var(--text); background: #161d26; border: 1px solid var(--line); border-radius: 5px; }
.mapping-help { display: grid; gap: 4px; margin: 8px 0 0; padding: 0; list-style: none; font-size: .72rem; color: var(--muted); }
.mapping-help strong { color: var(--text); }
form { margin-top: 6px; display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 4px; }
button { grid-column: span 3; cursor: pointer; }
p { color: var(--warn); font-size: .75rem; }
</style>
