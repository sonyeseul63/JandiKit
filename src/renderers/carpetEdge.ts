import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshStandardMaterial } from 'three';

const EDGE_THICKNESS = 0.06;

/** Trace triangle boundaries, including missing-data cutouts. */
export function createCarpetEdge(surface: BufferGeometry) {
  const index = surface.getIndex()!;
  const vertexCount = surface.getAttribute('position').count;
  const edges = new Map<number, [number, number]>();
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    const b = index.getX(i + 1);
    const c = index.getX(i + 2);
    for (const [from, to] of [[a, b], [b, c], [c, a]] as const) {
      const key = Math.min(from, to) * vertexCount + Math.max(from, to);
      if (!edges.delete(key)) edges.set(key, [from, to]);
    }
  }

  const geometry = new BufferGeometry();
  const positions = new BufferAttribute(new Float32Array(edges.size * 18), 3);
  geometry.setAttribute('position', positions);
  const material = new MeshStandardMaterial({ color: '#352136', roughness: 0.95, side: DoubleSide });
  const mesh = new Mesh(geometry, material);
  mesh.raycast = () => {}; // The visible surface resolves dates, including at cutouts.

  function update() {
    const source = surface.getAttribute('position');
    let i = 0;
    for (const [a, b] of edges.values()) {
      for (const [vertex, drop] of [[a, 0], [b, 0], [a, EDGE_THICKNESS], [b, 0], [b, EDGE_THICKNESS], [a, EDGE_THICKNESS]] as const) {
        positions.setXYZ(i++, source.getX(vertex), source.getY(vertex) - drop, source.getZ(vertex));
      }
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }

  update();
  return { mesh, update, dispose() { geometry.dispose(); material.dispose(); } };
}
