/**
 * "Latest wins" for async work: when several loads overlap, only the most
 * recently started one may apply its result. An older load that finishes late
 * is reported as 'superseded' and its result is discarded.
 */
export type LatestOutcome = 'applied' | 'superseded';

export class LatestOnly {
  private generation = 0;

  /** Invalidate anything in flight (e.g. when the user clears the image). */
  cancel(): void {
    this.generation++;
  }

  async run<T>(task: () => Promise<T>, apply: (value: T) => void, discard?: (value: T) => void): Promise<LatestOutcome> {
    const mine = ++this.generation;
    const value = await task(); // errors propagate to the caller
    if (mine !== this.generation) {
      discard?.(value);
      return 'superseded';
    }
    apply(value);
    return 'applied';
  }
}
