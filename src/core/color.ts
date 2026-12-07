/** Colours in RenderOptions are #rrggbb; background may also be 'transparent'. */
const HEX = /^#[0-9a-f]{6}$/i;

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX.test(value);
}

export function assertColor(value: string, label = 'color'): void {
  if (!isHexColor(value)) throw new RangeError(`${label} must be a #rrggbb colour, got ${String(value)}`);
}

export function assertBackground(value: string): void {
  if (value !== 'transparent') assertColor(value, 'background');
}
