import { BufferAttribute, BufferGeometry } from 'three';
import { assertSmoothing, INTERPOLATION_FACTOR, smoothHeights, type Heightmap } from '../core';
import { buildDenseLayout, writeDenseHeights, type DenseLayout } from './dense';
import { buildGridLayout, DEFAULT_SPACING, type GridLayout, type GridSpacing } from './grid';

/**
 * The physical geometries for one heightmap.
 *
 *  - `points` and `edges` always use the ORIGINAL observed heights: they stand
 *    for real days, so smoothing never moves them.
 *  - `surface` (used by Ocean / Carpet / Image) is the coarse grid when
 *    smoothing is 0 and no style is active, and a 4× bicubic-interpolated mesh
 *    when smoothing or style displacement is active. It is display-only; raw counts never change.
 *
 * Ownership: owned by ContributionScene. Renderers only reference these and
 * must never dispose them. The surface object is replaced (old one disposed)
 * only when dense sampling is enabled or disabled; check setSmoothing()'s result.
 */
export class ContributionGeometry {
  readonly edges: BufferGeometry;
  readonly points: BufferGeometry;
  readonly layout: GridLayout;
  readonly map: Heightmap;
  /** Grid spacing used for every geometry here (x = week, z = weekday). */
  readonly spacing: Readonly<GridSpacing>;
  private heights: Float32Array;
  private smoothed: Float32Array;
  private smoothing: number;
  private style: ((x: number, z: number) => number) | null;
  private dense: DenseLayout | null = null;
  private surfaceGeometry: BufferGeometry;

  constructor(
    map: Heightmap,
    heights: Float32Array,
    smoothing = 0,
    spacing: GridSpacing = DEFAULT_SPACING,
    style: ((x: number, z: number) => number) | null = null,
  ) {
    assertSmoothing(smoothing);
    this.map = map;
    this.spacing = spacing;
    this.heights = Float32Array.from(heights);
    this.smoothing = smoothing;
    this.style = style;
    this.smoothed = smoothHeights(map, this.heights, smoothing);
    this.layout = buildGridLayout(map, heights, spacing);

    // Own copies of positions so each geometry can be disposed independently.
    this.edges = new BufferGeometry();
    this.edges.setAttribute('position', new BufferAttribute(this.layout.surfacePositions.slice(), 3));
    this.edges.setIndex(new BufferAttribute(this.layout.edgeIndex, 1));

    this.points = new BufferGeometry();
    this.points.setAttribute('position', new BufferAttribute(this.layout.pointPositions, 3));

    this.surfaceGeometry = this.createSurface();
    this.updateBounds();
  }

  /** The current surface mesh geometry (coarse or interpolated). */
  get surface(): BufferGeometry {
    return this.surfaceGeometry;
  }

  get isInterpolated(): boolean {
    return this.dense !== null;
  }

  get currentSmoothing(): number {
    return this.smoothing;
  }

  /** Update Y in place (height slider). No reallocation; original counts untouched. */
  setHeights(heights: Float32Array): void {
    this.heights.set(heights);
    const edgePos = this.edges.getAttribute('position') as BufferAttribute;
    const pointPos = this.points.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < heights.length; i++) edgePos.setY(i, heights[i]!);
    this.layout.pointCells.forEach((cell, p) => pointPos.setY(p, heights[cell]!));
    edgePos.needsUpdate = true;
    pointPos.needsUpdate = true;
    this.refreshSurface();
    this.updateBounds();
  }

  /**
   * Updates the surface filters. Returns true when dense sampling toggles and
   * anything holding the old `surface` must re-read it.
   */
  setSmoothing(smoothing: number, style = this.style): boolean {
    assertSmoothing(smoothing);
    if (smoothing === this.smoothing && style === this.style) return false;
    const topologyChanges = (smoothing > 0 || style !== null) !== this.isInterpolated;
    this.style = style;
    this.smoothing = smoothing;
    if (topologyChanges) {
      const old = this.surfaceGeometry;
      this.surfaceGeometry = this.createSurface();
      old.dispose();
    } else {
      this.refreshSurface();
    }
    this.updateBounds();
    return topologyChanges;
  }

  private createSurface(): BufferGeometry {
    const g = new BufferGeometry();
    smoothHeights(this.map, this.heights, this.smoothing, this.smoothed);
    if (this.smoothing > 0 || this.style) {
      this.dense = buildDenseLayout(this.map, INTERPOLATION_FACTOR, this.spacing);
      writeDenseHeights(this.map, this.smoothed, this.dense, this.dense.positions);
      g.setAttribute('position', new BufferAttribute(this.dense.positions, 3));
      g.setAttribute('uv', new BufferAttribute(this.dense.uvs, 2));
      g.setIndex(new BufferAttribute(this.dense.index, 1));
    } else {
      this.dense = null;
      const positions = this.layout.surfacePositions.slice();
      for (let i = 0; i < this.heights.length; i++) positions[i * 3 + 1] = this.heights[i]!;
      g.setAttribute('position', new BufferAttribute(positions, 3));
      g.setAttribute('uv', new BufferAttribute(this.layout.surfaceUvs, 2));
      g.setIndex(new BufferAttribute(this.layout.surfaceIndex, 1));
    }
    this.applyStyle(g);
    g.computeVertexNormals();
    return g;
  }

  private refreshSurface(): void {
    const pos = this.surfaceGeometry.getAttribute('position') as BufferAttribute;
    if (this.dense) {
      smoothHeights(this.map, this.heights, this.smoothing, this.smoothed);
      writeDenseHeights(this.map, this.smoothed, this.dense, pos.array as Float32Array);
    } else {
      for (let i = 0; i < this.heights.length; i++) pos.setY(i, this.heights[i]!);
    }
    this.applyStyle(this.surfaceGeometry);
    pos.needsUpdate = true;
    this.surfaceGeometry.computeVertexNormals();
  }

  private applyStyle(geometry: BufferGeometry): void {
    if (!this.style || !this.dense) return;
    const pos = geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      if (this.dense.vertexQuad[i]! >= 0) pos.setY(i, pos.getY(i) + this.style(pos.getX(i), pos.getZ(i)));
    }
  }

  private updateBounds(): void {
    for (const g of [this.surfaceGeometry, this.edges, this.points]) {
      g.computeBoundingBox();
      g.computeBoundingSphere();
    }
  }

  dispose(): void {
    this.surfaceGeometry.dispose();
    this.edges.dispose();
    this.points.dispose();
  }
}
