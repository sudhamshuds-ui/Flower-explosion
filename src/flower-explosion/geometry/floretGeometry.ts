import * as THREE from 'three';

/**
 * Builds a lightweight 3D botanical floret tuft composed of 5 slender,
 * slightly arched, pointed petals radiating in a 3D starburst cup.
 *
 * Each petal is a 4-vertex tapered diamond (2 triangles) = 10 triangles
 * and 20 vertices per floret. Paired with 16,384 instanced florets (~82k petals),
 * this renders the plush, spiky feathery silhouette from the reference image
 * at a locked 60 FPS across desktop, mobile, and integrated GPUs.
 *
 * Custom attribute `aTip` encodes radial distance from floret base (0) to
 * petal tip (1) for velvety core darkening and translucent coral rim glow.
 */
export function createFloretGeometry(): THREE.BufferGeometry {
  const petalCount = 5;
  const positions: number[] = [];
  const normals: number[] = [];
  const tips: number[] = [];
  const indices: number[] = [];

  let vertexOffset = 0;

  for (let i = 0; i < petalCount; i++) {
    const azimuth = (i / petalCount) * Math.PI * 2 + (i % 2 === 0 ? 0.1 : -0.1);
    const elevation = i % 2 === 0 ? 0.56 : 0.22;
    const length = i % 2 === 0 ? 0.205 : 0.235;
    const halfWidth = i % 2 === 0 ? 0.036 : 0.031;
    const arch = i % 2 === 0 ? 0.032 : 0.044;

    const cosA = Math.cos(azimuth);
    const sinA = Math.sin(azimuth);

    const fx = cosA * Math.cos(elevation);
    const fy = Math.sin(elevation);
    const fz = sinA * Math.cos(elevation);

    const rx = -sinA;
    const ry = 0;
    const rz = cosA;

    const ux = ry * fz - rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy - ry * fx;

    const midDist = length * 0.46;
    const tipDrop = -arch * 0.12;

    const v0 = [fx * 0.01, fy * 0.01, fz * 0.01];
    const v1 = [
      fx * midDist - rx * halfWidth + ux * arch,
      fy * midDist - ry * halfWidth + uy * arch,
      fz * midDist - rz * halfWidth + uz * arch,
    ];
    const v2 = [
      fx * midDist + rx * halfWidth + ux * arch,
      fy * midDist + ry * halfWidth + uy * arch,
      fz * midDist + rz * halfWidth + uz * arch,
    ];
    const v3 = [
      fx * length + ux * tipDrop,
      fy * length + uy * tipDrop,
      fz * length + uz * tipDrop,
    ];

    const verts = [v0, v1, v2, v3];
    const tipVals = [0.0, 0.52, 0.52, 1.0];

    const nBase = new THREE.Vector3(fx * 0.5 + ux * 0.85, fy * 0.5 + uy * 0.85, fz * 0.5 + uz * 0.85).normalize();
    const nLeft = new THREE.Vector3(
      fx * 0.35 - rx * 0.45 + ux * 0.82,
      fy * 0.35 - ry * 0.45 + uy * 0.82,
      fz * 0.35 - rz * 0.45 + uz * 0.82,
    ).normalize();
    const nRight = new THREE.Vector3(
      fx * 0.35 + rx * 0.45 + ux * 0.82,
      fy * 0.35 + ry * 0.45 + uy * 0.82,
      fz * 0.35 + rz * 0.45 + uz * 0.82,
    ).normalize();
    const nTip = new THREE.Vector3(fx * 0.8 + ux * 0.6, fy * 0.8 + uy * 0.6, fz * 0.8 + uz * 0.6).normalize();

    const norms = [nBase, nLeft, nRight, nTip];

    for (let k = 0; k < 4; k++) {
      positions.push(verts[k][0], verts[k][1], verts[k][2]);
      normals.push(norms[k].x, norms[k].y, norms[k].z);
      tips.push(tipVals[k]);
    }

    indices.push(
      vertexOffset + 0,
      vertexOffset + 1,
      vertexOffset + 3,
      vertexOffset + 0,
      vertexOffset + 3,
      vertexOffset + 2,
    );

    vertexOffset += 4;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('aTip', new THREE.Float32BufferAttribute(tips, 1));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();

  return geometry;
}
