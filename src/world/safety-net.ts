import * as THREE from 'three';
import type { TerrainQuery } from '../core/types';

// Trace the physics zero contour so crossings stay open, including switchbacks.
export function buildSafetyNet(
  terrain: TerrainQuery,
  material: THREE.Material,
  postMaterial: THREE.Material,
) {
  const { minX, minZ, maxX, maxZ } = terrain.bounds;
  const step = 5;
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const posts: THREE.Matrix4[] = [];
  function corner(x: number, z: number) {
    return { x, z, d: terrain.sample(x, z).boundaryMargin };
  }
  let previous = Array.from({ length: Math.ceil((maxX - minX) / step) + 1 }, (_, i) =>
    corner(minX + i * step, minZ),
  );
  for (let z = minZ + step; z < maxZ + step; z += step) {
    const next = previous.map((p) => corner(p.x, z));
    for (let i = 1; i < next.length; i++) {
      const cell = [previous[i - 1], previous[i], next[i], next[i - 1]];
      const hits: THREE.Vector3[] = [];
      for (let k = 0; k < 4; k++) {
        const a = cell[k],
          b = cell[(k + 1) % 4];
        if (a.d < 0 === b.d < 0) continue;
        const t = a.d / (a.d - b.d),
          x = a.x + t * (b.x - a.x),
          z = a.z + t * (b.z - a.z);
        const y = terrain.sample(x, z).height;
        hits.push(new THREE.Vector3(x, y, z));
        if (k < 2) posts.push(new THREE.Matrix4().makeTranslation(x, y + 0.8, z));
      }
      for (let k = 0; k < hits.length; k += 2) {
        const a = hits[k],
          b = hits[k + 1],
          n = positions.length / 3;
        for (const p of [a, b]) positions.push(p.x, p.y - 0.12, p.z, p.x, p.y + 1.55, p.z);
        const u = a.distanceTo(b) * 0.42;
        uv.push(0, 0, 0, 1, u, 0, u, 1);
        indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
      }
    }
    previous = next;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const poles = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.045, 0.045, 1.95, 5),
    postMaterial,
    posts.length,
  );
  posts.forEach((m, i) => poles.setMatrixAt(i, m));
  return new THREE.Group().add(poles, new THREE.Mesh(geo, material));
}
