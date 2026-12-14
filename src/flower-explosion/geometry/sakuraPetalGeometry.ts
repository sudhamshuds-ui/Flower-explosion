import * as THREE from 'three';

/**
 * Procedurally builds a small, delicate, organically cupped 3D Sakura petal:
 * - Compact fine scale (~0.20 length) so hundreds to thousands read as a lush cloud
 * - Tapered stem base widening into a rounded silhouette with top V-notch
 * - Gentle 3D spoon curvature + soft ruffled edges
 * - Optimized 5 × 6 grid (60 triangles per petal) so 2,000 instanced petals
 *   render effortlessly at 60 FPS (~120k tris total).
 */
export function createSakuraPetalGeometry(): THREE.BufferGeometry {
  const segU = 5;
  const segV = 6;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const length = 0.205;
  const maxHalfWidth = 0.102;

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;

    const widthProfile =
      Math.pow(Math.sin(Math.pow(v, 0.72) * Math.PI), 0.78) * (0.88 + 0.18 * v);

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const s = u * 2 - 1;
      const absS = Math.abs(s);

      // Characteristic cherry-blossom cleft/notch at the top center
      const notchDepth = 0.145 * Math.pow(v, 3.2) * Math.exp(-absS * absS * 14.0);
      const yNorm = v - notchDepth;

      const ruffle = Math.sin(s * Math.PI * 2.0 + v * 1.4) * 0.004 * Math.pow(v, 1.3);

      const x = s * maxHalfWidth * widthProfile;
      const y = (yNorm - 0.46) * length;

      const cupAcross = (1.0 - s * s) * -0.026 * Math.sin(v * Math.PI);
      const archAlong = Math.sin(v * Math.PI) * 0.024 - Math.pow(v, 2.6) * 0.018;
      const z = cupAcross + archAlong + ruffle;

      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;

      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  return geometry;
}
