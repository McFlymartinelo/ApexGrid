// @ts-expect-error three ships no types
import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { ENGINE_VIEWS } from "@/lib/car-3d/engine-views";
import { EXTERNAL_MODELS } from "@/lib/car-3d/external-models";
// @ts-expect-error untyped module, only used by the viewer
import { PowerUnit } from "@/lib/car-3d/power-unit.mjs";

/** Unit cubes centred on the given [y, z], as one mesh. */
function cubes(name: string, centres: [number, number][]) {
  const position: number[] = [];
  const index: number[] = [];
  for (const [y, z] of centres) {
    const cube = new THREE.TetrahedronGeometry(1);
    const at = position.length / 3;
    const { array } = cube.attributes.position;
    for (let i = 0; i < array.length; i += 3) {
      position.push(array[i], array[i + 1] + y, array[i + 2] + z);
      index.push(at + i / 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ name }));
}

function setup() {
  const body = cubes("paint", [[50, 80]]);
  const engine = cubes("generics", [
    [40, 80],
    [40, 160],
  ]);
  const battery = cubes("battery", [[20, 30]]);
  const model = new THREE.Group().add(body, engine);
  model.updateMatrixWorld(true);
  const parent = new THREE.Group();
  const unit = new PowerUnit(model, parent, ENGINE_VIEWS.FER, [
    { name: "batt", geometry: battery.geometry, material: battery.material },
  ]);
  return { body, engine, own: parent.children[0], unit };
}

describe("PowerUnit", () => {
  it("opens the bodywork, then puts everything back", () => {
    const { body, own, unit } = setup();
    const closed = body.material;
    expect(own.visible).toBe(false);
    unit.show(1);
    expect(own.visible).toBe(true);
    expect(body.material).not.toBe(closed);
    expect(body.children[0].visible).toBe(true);
    unit.show(0);
    expect(own.visible).toBe(false);
    expect(body.material).toBe(closed);
    expect(body.children[0].visible).toBe(false);
    expect(body.castShadow).toBe(true);
  });

  it("marks the engine parts inside their zone only", () => {
    const { engine, own } = setup();
    const part = Array.from(engine.geometry.attributes.part.array);
    expect(new Set(part.slice(0, part.length / 2))).toEqual(new Set([1]));
    expect(new Set(part.slice(part.length / 2))).toEqual(new Set([0]));
    expect(own.children[0].geometry.attributes.part.getX(0)).toBe(4);
  });
});

it("describes the engine of every external model", () => {
  expect(Object.keys(ENGINE_VIEWS).sort()).toEqual(Object.keys(EXTERNAL_MODELS).sort());
});
