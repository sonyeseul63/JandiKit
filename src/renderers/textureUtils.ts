import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, SRGBColorSpace, UnsignedByteType } from 'three';
import type { PixelImage } from './patterns';

/** Wraps generated pixels in an sRGB DataTexture. Caller owns and disposes it. */
export function toDataTexture(img: PixelImage, mipmaps = true): DataTexture {
  const texture = new DataTexture(img.data, img.width, img.height, RGBAFormat, UnsignedByteType);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = LinearFilter;
  texture.minFilter = mipmaps ? LinearMipmapLinearFilter : LinearFilter;
  texture.generateMipmaps = mipmaps;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
