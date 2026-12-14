import * as THREE from 'three';

/**
 * Procedurally builds a delicate, organically cupped 3D Sakura (cherry blossom) petal:
 * - Tapered narrow stem base widening into a plush rounded silhouette
 * - Characteristic subtle central V-notch at the top petal margin
 * - Gentle 3D spoon/cup curvature + soft ruffled outer edges
 * - Smooth vertex normals + UV coordinates (u = across width 0..1, v = base 0 to tip 1)
 *
 * Grid resolution: 8 x 10 segments (~160 triangles) — looks silky smooth even close-up
 * while staying effortless to render for 260 instanced petals (~41k tris total).
 */
export function createSakuraPetalGeometry(): THREE.BufferGeometry {
  const segU = 8;
  const segV = 10;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const length = 0.42;
  const maxHalfWidth = 0.21;

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 = base, 1 = notched tip

    // Organic sakura width envelope: narrow base -> full rounded upper-mid -> gently rounded top
    const widthProfile =
      Math.pow(Math.sin(Math.pow(v, 0.72) * Math.PI), 0.78) * (0.88 + 0.18 * v);

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU; // 0 = left edge, 0.5 = centerline, 1 = right edge
      const s = u * 2 - 1; // -1 .. +1 across width
      const absS = Math.abs(s);

      // Subtle characteristic cherry-blossom cleft/notch at the center of the top edge
      const notchDepth = 0.145 * Math.pow(v, 3.2) * Math.exp(-absS * absS * 14.0);
      const yNorm = v - notchDepth;

      // Slight organic asymmetry & delicate scalloped margin
      const ruffle = Math.sin(s * Math.PI * 2.0 + v * 1.4) * 0.008 * Math.pow(v, 1.3);

      const x = s * maxHalfWidth * widthProfile;
      const y = (yNorm - 0.46) * length;

      // 3D spoon/cup curvature: concave across width + gentle longitudinal arch + curled tip
      const cupAcross = (1.0 - s * s) * -0.052 * Math.sin(v * Math.PI);
      const archAlong = Math.sin(v * Math.PI) * 0.048 - Math.pow(v, 2.6) * 0.036;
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
