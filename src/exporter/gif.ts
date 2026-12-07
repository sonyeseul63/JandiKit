/** GIF89a PoC with a fixed 216-color cube and one transparent index. */
export function encodeGif(
  frames: Iterable<Uint8Array | Uint8ClampedArray>, width: number, height: number, fps: number,
): Uint8Array<ArrayBuffer> {
  const output: number[] = [];
  const word = (n: number) => output.push(n & 255, (n >> 8) & 255);
  const ascii = (s: string) => { for (const char of s) output.push(char.charCodeAt(0)); };
  ascii('GIF89a');
  word(width); word(height);
  output.push(0xf7, 0, 0);
  for (let i = 0; i < 256; i++) {
    const color = Math.max(0, i - 1);
    output.push(Math.floor(color / 36) % 6 * 51, Math.floor(color / 6) % 6 * 51, color % 6 * 51);
  }
  output.push(0x21, 0xff, 11);
  ascii('NETSCAPE2.0');
  output.push(3, 1, 0, 0, 0);
  let frameIndex = 0;
  for (const frame of frames) {
    if (frame.length !== width * height * 4) throw new RangeError('Unexpected GIF frame size.');
    output.push(0x21, 0xf9, 4, 9); // clear the previous frame to the transparent background
    word(Math.round((frameIndex + 1) * 100 / fps) - Math.round(frameIndex * 100 / fps));
    frameIndex++;
    output.push(0, 0, 0x2c);
    word(0); word(0); word(width); word(height);
    output.push(0, 8);
    const compressed = compressFrame(frame);
    for (let i = 0; i < compressed.length; i += 255) {
      const block = compressed.slice(i, i + 255);
      output.push(block.length, ...block);
    }
    output.push(0);
  }
  output.push(0x3b);
  return Uint8Array.from(output);
}

function compressFrame(frame: Uint8Array | Uint8ClampedArray): number[] {
  const clear = 256;
  const end = 257;
  let nextCode = 258;
  const table = new Map<number, number>();
  const bytes: number[] = [];
  let bits = 0, pending = 0;
  function code(value: number) {
    pending |= value << bits;
    bits += 9;
    while (bits >= 8) {
      bytes.push(pending & 255);
      pending >>>= 8;
      bits -= 8;
    }
  }
  function index(i: number): number {
    if (frame[i + 3]! < 128) return 0;
    return 1 + Math.round(frame[i]! / 51) * 36 + Math.round(frame[i + 1]! / 51) * 6 + Math.round(frame[i + 2]! / 51);
  }
  code(clear);
  let prefix = index(0);
  for (let i = 4; i < frame.length; i += 4) {
    const pixel = index(i);
    const key = prefix * 256 + pixel;
    const found = table.get(key);
    if (found !== undefined) {
      prefix = found;
      continue;
    }
    code(prefix);
    if (nextCode >= 510) {
      code(clear);
      nextCode = 258;
      table.clear();
    } else {
      table.set(key, nextCode++);
    }
    prefix = pixel;
  }
  code(prefix);
  code(end);
  if (bits) bytes.push(pending & 255);
  return bytes;
}
