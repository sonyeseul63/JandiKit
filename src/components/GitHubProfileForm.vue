<script setup lang="ts">
import { reactive } from 'vue';
import { recentGitHubRange, type GitHubDateRange } from '../providers/publicProfile';

const props = defineProps<{ initialLogin: string; busy: boolean; error: string | null }>();
const emit = defineEmits<{ load: [login: string, range: GitHubDateRange] }>();
const defaults = recentGitHubRange();
const fields = reactive({ login: props.initialLogin, ...defaults });
</script>

<template>
  <section class="github-source">
    <h2>GitHub data</h2>
    <form @submit.prevent="emit('load', fields.login.trim(), { from: fields.from, to: fields.to })">
      <label>
        GitHub username
        <input v-model.trim="fields.login" name="github-login" type="text" placeholder="octocat" required
          maxlength="39" autocomplete="off" spellcheck="false" />
      </label>
      <div class="dates">
        <label>
          Start date
          <input v-model="fields.from" name="github-from" type="date" :max="fields.to || defaults.to" required />
        </label>
        <label>
          End date
          <input v-model="fields.to" name="github-to" type="date" :min="fields.from" :max="defaults.to" required />
        </label>
      </div>
      <button type="submit" :disabled="busy">{{ busy ? 'Loading…' : 'Load contributions' }}</button>
    </form>
    <p v-if="error" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
h2 { margin: 0 0 8px; font-size: 0.8rem; }
form, label { display: grid; gap: 5px; }
form { gap: 8px; }
label { min-width: 0; font-size: 0.75rem; color: var(--muted); }
.dates { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
input, button {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: 7px;
  padding: 7px 8px;
  background: #161d26;
  color: var(--text);
  font: inherit;
}
input[type='date'] { color-scheme: dark; }
button { background: #244b38; cursor: pointer; font-size: 0.78rem; }
button:disabled { opacity: 0.65; cursor: wait; }
p { color: var(--warn); margin: 6px 0 0; font-size: 0.75rem; }
</style>
