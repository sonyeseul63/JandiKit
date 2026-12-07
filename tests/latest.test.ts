import { describe, expect, it } from 'vitest';
import { LatestOnly } from '../src/viewer/latest';
import { isSupportedImageType } from '../src/viewer/imageLoader';

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}

describe('LatestOnly (image load races)', () => {
  it('applies only the most recently started load, even if an older one finishes last', async () => {
    const gate = new LatestOnly();
    const applied: string[] = [];
    const discarded: string[] = [];
    const slow = deferred<string>();
    const fast = deferred<string>();
    const first = gate.run(() => slow.promise, (v) => applied.push(v), (v) => discarded.push(v));
    const second = gate.run(() => fast.promise, (v) => applied.push(v), (v) => discarded.push(v));
    fast.resolve('second.png');
    expect(await second).toBe('applied');
    slow.resolve('first.png');
    expect(await first).toBe('superseded');
    expect(applied).toEqual(['second.png']);
    expect(discarded).toEqual(['first.png']);
  });

  it('cancel() makes an in-flight load superseded (e.g. image removed meanwhile)', async () => {
    const gate = new LatestOnly();
    const applied: string[] = [];
    const d = deferred<string>();
    const run = gate.run(() => d.promise, (v) => applied.push(v));
    gate.cancel();
    d.resolve('late.png');
    expect(await run).toBe('superseded');
    expect(applied).toEqual([]);
  });

  it('propagates load errors without applying anything', async () => {
    const gate = new LatestOnly();
    const applied: string[] = [];
    await expect(gate.run(() => Promise.reject(new Error('bad')), (v: string) => applied.push(v))).rejects.toThrow('bad');
    expect(applied).toEqual([]);
  });
});

describe('supported image types', () => {
  it('accepts PNG/JPEG/WebP only', () => {
    for (const t of ['image/png', 'image/jpeg', 'image/webp']) expect(isSupportedImageType(t)).toBe(true);
    for (const t of ['image/gif', 'image/svg+xml', 'application/pdf', '']) expect(isSupportedImageType(t)).toBe(false);
  });
});
