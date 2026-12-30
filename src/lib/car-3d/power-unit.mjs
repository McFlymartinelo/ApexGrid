/**
 * Opens a see-through window in the bodywork of an external model and shows the
 * power unit behind it. See engine-views.ts for what each model contains.
 */
import * as THREE from "three";

/** The window spreads both ways from here. */
const CENTRE = 85;
const WINDOW = [30, 192];
/** Baked occlusion left on the engine of the model, from 0 to 1. */
const OPEN_SHADE = 0.3;
/** Ahead of this, the model has its fuel tank: it hides the battery. */
const TANK = 50;
/** Written per vertex, from 1; 0 is no part. */
const PARTS = ["ice", "turbo", "mguk", "batt"];

const PARS = `uniform vec2 opening; uniform float selected, casing; varying vec3 vStudio; varying float vPart;
bool within(vec3 lo, vec3 hi) {
  vec3 q = vec3(abs(vStudio.x), vStudio.yz);
  return all(greaterThanEqual(q, lo)) && all(lessThanEqual(q, hi));
}
void main() {
  // Narrower between the rear wheels, and above the floor.
  bool open = within(vec3(0., 14., opening.x), vec3(vStudio.z > 135. ? 45. : 100., 135., opening.y));
`;
const DISCARD = {
  shell: "if (open) discard;",
  ghost: "if (!open) discard;",
  engine: `if (open && (vStudio.z < ${TANK}. || vStudio.z > casing && vStudio.y > 22. && vStudio.y < 57.)) discard;`,
};
const GLOW = `#include <emissivemap_fragment>
if (selected > .5 && abs(vPart - selected) < .5) {
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0., .79, .65), .6);
  totalEmissiveRadiance += diffuseColor.rgb * .3;
}`;
/** Faint, except on the outline of the bodywork. */
const VEIL = `#include <opaque_fragment>
gl_FragColor.a = .06 + .35 * pow(1. - abs(dot(normalize(vViewPosition), normal)), 2.5);`;

function patched(material, role, uniforms) {
  const copy = material.clone();
  copy.onBeforeCompile = (shader, renderer) => {
    material.onBeforeCompile(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    // Baked with the bodywork closed: too dark once it is open.
    if (role === "engine" && shader.uniforms.shade)
      shader.uniforms.shade.value = OPEN_SHADE;
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "attribute float part; varying vec3 vStudio; varying float vPart;\nvoid main() {")
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvPart = part;\nvStudio = (modelMatrix * vec4(transformed, 1.)).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", PARS + (DISCARD[role] ?? ""))
      .replace("#include <emissivemap_fragment>", GLOW);
    if (role === "ghost")
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        VEIL,
      );
  };
  copy.customProgramCacheKey = () =>
    `${role}|${material.customProgramCacheKey()}`;
  if (role === "ghost")
    Object.assign(copy, {
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    });
  return copy;
}

/** Root vertex of the textured island of each vertex. */
function islands({ index, attributes }) {
  const { count } = attributes.position;
  const parent = Int32Array.from({ length: count }, (_, i) => i);
  const root = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  for (let t = 0; t < index.count; t += 3) {
    const a = root(index.getX(t));
    parent[root(index.getX(t + 1))] = a;
    parent[root(index.getX(t + 2))] = a;
  }
  return root;
}

/** Tells the parts of the modelled engine apart, by whole islands. */
function markParts(mesh, zones) {
  const { attributes } = mesh.geometry;
  const { count } = attributes.position;
  const root = islands(mesh.geometry);
  const boxes = new Map();
  const p = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const r = root(i);
    if (!boxes.has(r)) boxes.set(r, new THREE.Box3());
    boxes
      .get(r)
      .expandByPoint(p.fromBufferAttribute(attributes.position, i).applyMatrix4(mesh.matrixWorld));
  }
  const within = (v, [lo, hi]) => v >= lo && v <= hi;
  const partOf = new Map();
  for (const [r, box] of boxes) {
    box.getCenter(p);
    partOf.set(
      r,
      1 + PARTS.findIndex((id) => zones[id] && within(p.y, zones[id].y) && within(p.z, zones[id].z)),
    );
  }
  mesh.geometry.setAttribute(
    "part",
    new THREE.BufferAttribute(Float32Array.from({ length: count }, (_, i) => partOf.get(root(i))), 1),
  );
}

/** Leaves out the islands that start ahead of `from`. */
function behind(geometry, from) {
  const { index, attributes } = geometry;
  const root = islands(geometry);
  const ahead = new Set();
  for (const i of index.array) if (attributes.position.getZ(i) < from) ahead.add(root(i));
  geometry.setIndex(Array.from(index.array).filter((i) => !ahead.has(root(i))));
}

/**
 * `ownParts` lists the meshes of our own car as { name, geometry, material }.
 * Everything stays hidden until show() is called with more than 0.
 */
export class PowerUnit {
  constructor(model, parent, view, ownParts) {
    this.uniforms = {
      opening: { value: new THREE.Vector2(CENTRE, CENTRE) },
      selected: { value: 0 },
      casing: { value: view.turboFrom ?? 1e4 },
    };
    this.shells = [];
    const copies = { shell: new Map(), ghost: new Map(), engine: new Map() };
    const copy = (material, role) => {
      if (!copies[role].has(material))
        copies[role].set(material, patched(material, role, this.uniforms));
      return copies[role].get(material);
    };
    const meshes = [];
    model.traverse((mesh) => mesh.isMesh && meshes.push(mesh));
    for (const mesh of meshes) {
      const engine = view.material?.test(mesh.material.name);
      if (engine) markParts(mesh, view.zones);
      const ghost = new THREE.Mesh(mesh.geometry, copy(mesh.material, "ghost"));
      ghost.visible = false;
      mesh.add(ghost);
      this.shells.push({
        mesh,
        engine,
        ghost,
        closed: mesh.material,
        open: copy(mesh.material, engine ? "engine" : "shell"),
      });
    }
    this.own = new THREE.Group();
    this.own.visible = false;
    for (const { name, geometry, material } of ownParts) {
      if (name === "turbo" && view.turboFrom) behind(geometry, view.turboFrom);
      const part = new Float32Array(geometry.attributes.position.count);
      geometry.setAttribute(
        "part",
        new THREE.BufferAttribute(part.fill(1 + PARTS.indexOf(name)), 1),
      );
      const mesh = new THREE.Mesh(geometry, patched(material, "own", this.uniforms));
      mesh.castShadow = mesh.receiveShadow = true;
      this.own.add(mesh);
    }
    parent.add(this.own);
  }

  /** From 0, bodywork closed, to 1. */
  show(amount) {
    this.uniforms.opening.value.set(
      THREE.MathUtils.lerp(CENTRE, WINDOW[0], amount),
      THREE.MathUtils.lerp(CENTRE, WINDOW[1], amount),
    );
    const open = amount > 0;
    if (open === this.own.visible) return false;
    this.own.visible = open;
    for (const { mesh, engine, ghost, closed, open: cut } of this.shells) {
      mesh.material = open ? cut : closed;
      // The bodywork would keep the engine in the dark.
      mesh.castShadow = engine || !open;
      ghost.visible = open && !engine;
    }
    return true;
  }

  select(part) {
    this.uniforms.selected.value = 1 + PARTS.indexOf(part);
  }
}
