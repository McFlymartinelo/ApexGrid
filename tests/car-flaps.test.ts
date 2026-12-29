// @ts-expect-error three ships no types
import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { EXTERNAL_MODELS } from "@/lib/car-3d/external-models";
import { FLAP_ZONES } from "@/lib/car-3d/flap-zones";
// @ts-expect-error untyped module, only used by the viewer
import { cutFlaps } from "@/lib/car-3d/flaps.mjs";

/** Flat quads in the xz plane, as [x0, x1, y, z0, z1], in one mesh. */
function model(quads: [number, number, number, number, number][]) {
  const position: number[] = [];
  const index: number[] = [];
  for (const [x0, x1, y, z0, z1] of quads) {
    const at = position.length / 3;
    position.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1);
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
  mesh.position.set(0, 0, 100);
  mesh.updateMatrixWorld(true);
  return mesh;
}

const cut = (mesh: unknown, span?: number, core?: number) =>
  cutFlaps(
    mesh,
    new THREE.Group(),
    [{ y: [1, 3], z: [90, 110], span, core, hinge: [2, 105], angle: 0.5 }],
    { value: 0 },
  )[0].hinge;

describe("cutFlaps", () => {
  it("moves the pieces in the zone and keeps the rest", () => {
    const mesh = model([
      [-5, 5, 2, 0, 5],
      [-5, 5, 0, 0, 5],
      [-4, 4, 2, 0, 50],
    ]);
    const hinge = cut(mesh);
    const flap = hinge.children[0];
    expect(flap.geometry.index.count).toBe(6);
    expect(mesh.geometry.index.count).toBe(12);
    // Closed, the flap is exactly where it was.
    hinge.updateMatrixWorld(true);
    const { index, attributes } = flap.geometry;
    const box = new THREE.Box3();
    // Its attributes are shared with the fixed part: read its own corners.
    for (const i of index.array)
      box.expandByPoint(
        new THREE.Vector3()
          .fromBufferAttribute(attributes.position, i)
          .applyMatrix4(flap.matrixWorld),
      );
    expect(box.min.toArray()).toEqual([-5, 2, 100]);
    expect(box.max.toArray()).toEqual([5, 2, 105]);
  });

  it("cuts a flap off the endplate it is joined to", () => {
    const quads: Parameters<typeof model>[0] = [
      [-5, 5, 2, 0, 5],
      [5, 8, 2, 0, 5],
      [8, 9, 2, 0, 50],
    ];
    expect(cut(model(quads)).children).toHaveLength(0);
    const flap = cut(model(quads), 6).children[0];
    // Along with the strip that leads to the endplate.
    expect(flap.geometry.index.count).toBe(12);
  });

  it("cuts the flaps off the nose between them", () => {
    const quads: Parameters<typeof model>[0] = [
      [-8, -2, 2, 0, 5],
      [-2, -1, 2, 0, 5],
      [-1, 1, 2, 0, 50],
      [1, 2, 2, 0, 5],
      [2, 8, 2, 0, 5],
    ];
    // The nose shares its front corners with the strips on either side.
    expect(cut(model(quads)).children).toHaveLength(0);
    const flap = cut(model(quads), undefined, 1.5).children[0];
    expect(flap.geometry.index.count).toBe(24);
  });
});

it("only opens the wings of teams that have an external model", () => {
  for (const team of Object.keys(FLAP_ZONES)) expect(EXTERNAL_MODELS).toHaveProperty(team);
});
