import { ABSOLUTE_CUTS } from '../../src/core';
import { loadSamplePreset } from '../../src/providers/mock';
import { loadPublishedCalendar } from '../../src/providers/published';
import { Viewer } from '../../src/viewer/Viewer';

const report = document.querySelector<HTMLPreElement>('#result')!;
const host = document.querySelector<HTMLElement>('#viewer')!;
const results: string[] = [];
let viewer: Viewer | undefined;
function pass(ok: boolean, label: string) {
  if (!ok) throw new Error(label);
  results.push(label);
}
try {
  viewer = new Viewer(host, { options: { mode: 'forest' } });
  const actual = new URLSearchParams(location.search).has('actual');
  const calendar = actual ? await loadPublishedCalendar('/data/contributions.json') : loadSamplePreset('forest-review');
  if (!calendar || (actual && calendar.source !== 'github')) throw new Error('No local GitHub snapshot.');
  viewer.setData(calendar);
  await viewer.setForestModel('kenney');
  const pose = viewer.getCameraPose();
  viewer.setMode('original');
  pass(viewer.getDebugInfo().mode === 'original', 'Original renders the same loaded calendar');
  viewer.setMode('forest');
  pass(viewer.getCameraPose().position.every((value, i) => Math.abs(value - pose.position[i]!) < 1e-6), 'Forest camera restored');
  viewer.setOptions({ mapping: { mode: 'absolute', cuts: ABSOLUTE_CUTS } });
  const png = await viewer.exportPng({ width: 1200, height: 400, framing: 'fit', transparent: true, forestFraming: 'readme' });
  const bitmap = await createImageBitmap(png.blob);
  const canvas = document.createElement('canvas');
  canvas.width = png.width;
  canvas.height = png.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  pass(ctx.getImageData(0, 0, 1, 1).data[3] === 0, 'README PNG has a transparent margin');
  for (const motion of ['orbit', 'swing'] as const) {
    const gif = await viewer.exportGif({ width: 480, height: 200, fps: 12, frames: 12, transparent: true, motion });
    const gifBitmap = await createImageBitmap(gif.blob);
    pass(gifBitmap.width === 480 && gifBitmap.height === 200, `GIF ${motion} is browser-decodable`);
    gifBitmap.close();
  }
  report.textContent = `PASS: ${actual ? 'GitHub snapshot' : 'sample'}\n${results.join('\n')}`;
} catch (error) {
  report.textContent = `FAIL: ${String(error)}\n${results.join('\n')}`;
} finally {
  viewer?.dispose();
}
