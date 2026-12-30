/**
 * Cuts the moving flaps out of an external model once it is loaded, so its file
 * stays as it is. See flap-zones.ts for the zones.
 */
import * as THREE from "three";

/** Pieces of a mesh as a root per vertex, joined by position except where `cut`. */
function pieces(index, position, cut) {
  const parent = Int32Array.from({ length: position.count }, (_, i) => i);
  const root = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  // Vertices are split along texture seams: same place, same piece.
  // Quantized files store positions between -1 and 1.
  const seen = new Map();
  const step = (v) => Math.round((v + 1) * 32767);
  for (let i = 0; i < position.count; i++) {
    if (cut(i)) continue;
    const key =
      (step(position.getX(i)) * 65536 + step(position.getY(i))) * 65536 +
      step(position.getZ(i));
    const twin = seen.get(key);
    if (twin === undefined) seen.set(key, i);
    else parent[root(i)] = root(twin);
  }
  for (let t = 0; t < index.count; t += 3) {
    const [a, b, c] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    if (cut(a) || cut(b) || cut(c)) continue;
    parent[root(a)] = root(b);
    parent[root(b)] = root(c);
  }
  return root;
}

/** Triangles of the pieces lying wholly in the zone, and all the others. */
function split(mesh, zone) {
  const { index, attributes } = mesh.geometry;
  const { position } = attributes;
  const { span = Infinity, core = 0 } = zone;
  const world = new Float32Array(position.count * 3);
  const p = new THREE.Vector3();
  for (let i = 0; i < position.count; i++)
    p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).toArray(world, 3 * i);

  const cut = (i) => Math.abs(world[3 * i]) > span || Math.abs(world[3 * i]) < core;
  const root = pieces(index, position, cut);
  const outside = new Set();
  for (let i = 0; i < position.count; i++) {
    const y = world[3 * i + 1],
      z = world[3 * i + 2];
    if (
      cut(i) ||
      y < zone.y[0] || y > zone.y[1] || z < zone.z[0] || z > zone.z[1]
    )
      outside.add(root(i));
  }
  const moving = [],
    fixed = [];
  for (let t = 0; t < index.count; t += 3) {
    const corners = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    // One corner is enough: the last strip reaches into the endplate.
    const flap = corners.some((i) => !outside.has(root(i)));
    (flap ? moving : fixed).push(...corners);
  }
  return { moving, fixed };
}

/** Same look, turned turquoise by the shared `tint` uniform (0 or 1). */
function tinted(material, tint) {
  const copy = material.clone();
  copy.onBeforeCompile = (shader, renderer) => {
    material.onBeforeCompile(shader, renderer);
    shader.uniforms.flapTint = tint;
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "uniform float flapTint;\nvoid main() {")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0., .79, .65), .75 * flapTint);
totalEmissiveRadiance += diffuseColor.rgb * .35 * flapTint;
metalnessFactor *= 1. - flapTint;`,
      );
  };
  copy.customProgramCacheKey = () => `flap|${material.customProgramCacheKey()}`;
  return copy;
}

/**
 * Moves the flaps of `model` into hinged groups added to `parent`, whose own
 * matrix must be the identity. Returns [{ hinge, angle }].
 */
export function cutFlaps(model, parent, zones, tint) {
  const materials = new Map();
  return zones.map((zone) => {
    const box = new THREE.Box3(
      new THREE.Vector3(-Infinity, zone.y[0], zone.z[0]),
      new THREE.Vector3(Infinity, zone.y[1], zone.z[1]),
    );
    const hinge = new THREE.Group();
    hinge.position.set(0, ...zone.hinge);
    const back = new THREE.Matrix4().makeTranslation(0, -zone.hinge[0], -zone.hinge[1]);
    model.traverse((mesh) => {
      if (!mesh.isMesh || !mesh.geometry.index) return;
      mesh.geometry.computeBoundingBox();
      if (!mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld).intersectsBox(box))
        return;
      const { moving, fixed } = split(mesh, zone);
      if (!moving.length) return;
      const geometry = new THREE.BufferGeometry();
      for (const name in mesh.geometry.attributes)
        geometry.setAttribute(name, mesh.geometry.attributes[name]);
      geometry.setIndex(moving);
      mesh.geometry.setIndex(fixed);
      if (!materials.has(mesh.material))
        materials.set(mesh.material, tinted(mesh.material, tint));
      const flap = new THREE.Mesh(geometry, materials.get(mesh.material));
      flap.castShadow = flap.receiveShadow = true;
      flap.matrixAutoUpdate = false;
      flap.matrix.multiplyMatrices(back, mesh.matrixWorld);
      hinge.add(flap);
    });
    parent.add(hinge);
    return { hinge, angle: zone.angle };
  });
}
