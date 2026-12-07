/**
 * Loads a user-chosen image file in the browser. The file never leaves the
 * device: it is read through a short-lived object URL that is revoked as soon
 * as the image has been decoded.
 *
 * Limits (docs/02, defaults that can be tuned after testing):
 *   - PNG / JPEG / WebP only
 *   - file size <= 10 MiB (checked before decoding)
 *   - decoded size <= 4096 × 4096
 */
export const SUPPORTED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGE_DIMENSION = 4096;
/**
 * Neutral border added around the image; Contain shows it outside the picture.
 * 32 px keeps the border colour clean in mipmap levels up to 32× minification
 * (with only a thin border, shrunken mip levels tint it with the image's edge colours).
 */
export const IMAGE_PAD_PX = 32;
export const IMAGE_PAD_COLOR = '#2b3038';

export type ImageLoadErrorCode = 'type' | 'empty' | 'file-size' | 'dimensions' | 'decode';

export class ImageLoadError extends Error {
  override name = 'ImageLoadError';
  readonly code: ImageLoadErrorCode;

  constructor(message: string, code: ImageLoadErrorCode) {
    super(message);
    this.code = code;
  }
}

export function isSupportedImageType(type: string): boolean {
  return (SUPPORTED_IMAGE_TYPES as readonly string[]).includes(type);
}

const mib = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MiB`;

/** Checks that can run before decoding. Throws ImageLoadError. */
export function validateImageFile(file: { type: string; size: number; name?: string }): void {
  const name = file.name || 'This file';
  if (!isSupportedImageType(file.type)) {
    throw new ImageLoadError(`${name} is ${file.type || 'an unknown type'}. Use a PNG, JPEG or WebP image.`, 'type');
  }
  if (file.size === 0) throw new ImageLoadError(`${name} is empty.`, 'empty');
  if (file.size > MAX_IMAGE_BYTES) {
    throw new ImageLoadError(`${name} is ${mib(file.size)}. The limit is ${mib(MAX_IMAGE_BYTES)}.`, 'file-size');
  }
}

/** Checks on the decoded pixel size. Throws ImageLoadError. */
export function validateImageDimensions(width: number, height: number, name = 'The image'): void {
  if (!(width > 0 && height > 0)) throw new ImageLoadError(`${name} has no pixels.`, 'decode');
  if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
    throw new ImageLoadError(
      `${name} is ${width}×${height} px. The limit is ${MAX_IMAGE_DIMENSION}×${MAX_IMAGE_DIMENSION} px.`,
      'dimensions',
    );
  }
}

/** A decoded image ready to become a texture. `source` is the padded canvas. */
export interface PreparedImage {
  source: HTMLCanvasElement;
  /** Original image size in pixels (without padding). */
  width: number;
  height: number;
  pad: number;
}

export async function loadImageFile(file: File): Promise<PreparedImage> {
  validateImageFile(file);
  const url = URL.createObjectURL(file);
  let img: HTMLImageElement;
  try {
    img = new Image();
    img.src = url;
    await img.decode(); // EXIF orientation is applied by the browser
  } catch {
    throw new ImageLoadError(`${file.name || 'The image'} could not be read. The file may be damaged.`, 'decode');
  } finally {
    URL.revokeObjectURL(url);
  }
  const width = img.naturalWidth;
  const height = img.naturalHeight;
  validateImageDimensions(width, height, file.name || undefined);

  const canvas = document.createElement('canvas');
  canvas.width = width + IMAGE_PAD_PX * 2;
  canvas.height = height + IMAGE_PAD_PX * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ImageLoadError('This browser could not prepare the image.', 'decode');
  ctx.fillStyle = IMAGE_PAD_COLOR;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, IMAGE_PAD_PX, IMAGE_PAD_PX);
  return { source: canvas, width, height, pad: IMAGE_PAD_PX };
}
