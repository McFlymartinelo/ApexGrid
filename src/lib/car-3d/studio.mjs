/**
 * Three.js studio: physical materials, soft boxes and shadows. Shows external
 * GLB models in the app (see detailed.mjs) and, in prototypes/car-three only,
 * our own car with the meshes and livery canvas of renderer.mjs.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { carDetails } from "./details.mjs";
import { cutFlaps } from "./flaps.mjs";
import { AMBIENT_OCCLUSION } from "./ambient-occlusion.mjs";
import { buildCar } from "./geometry.mjs";
import { LIVERIES } from "./liveries.mjs";

const AO_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const AO_VALUES = Float32Array.from(
  AMBIENT_OCCLUSION,
  (c) => (AO_ALPHABET.indexOf(c) / 63) ** 2,
);
/** Exterior mesh groups. */
const GROUPS = ["body", "solid", "fwing", "rwing"];
/** Nose to rear wing, in centimetres. */
const CAR_LENGTH = 520;
/** Strength of the baked occlusion on external models, from 0 to 1. */
const MODEL_SHADE = 0.7;
const KEY_LIGHT = new THREE.Vector3(0.4, 0.86, -0.32).normalize();

// Khronos Neutral minus its black offset, which crushes carbon and tyres.
THREE.ShaderChunk.tonemapping_pars_fragment =
  THREE.ShaderChunk.tonemapping_pars_fragment.replace(
    /vec3 CustomToneMapping\(\s*vec3 color\s*\)\s*\{[^}]*\}/,
    `vec3 CustomToneMapping(vec3 color) {
  color *= toneMappingExposure;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < .7) return color;
  float soft = 1. - .09 / (peak - .4);
  return mix(color * soft / peak, vec3(soft), 1. - 1. / (.12 * (peak - soft) + 1.));
}`,
  );

// Material ids are listed at the top of geometry.mjs.
const KINDS = {
  paint: { ids: [1, 2, 3, 7, 9, 12], clearcoat: 1, clearcoatRoughness: 0.03, specularIntensity: 0.25 },
  carbon: { ids: [4], clearcoat: 0.55, clearcoatRoughness: 0.16 },
  rubber: { ids: [5], specularIntensity: 0.55 },
  plain: { ids: [6, 8, 10] },
  glass: { ids: [11], clearcoat: 1, clearcoatRoughness: 0.01 },
};

const VERTEX_PARS = `
attribute vec4 paint; attribute float occlusion;
varying vec4 vPaint; varying float vOcc; varying vec3 vObj; varying vec3 vObjN;
void main() {
  vPaint = paint; vOcc = occlusion; vObj = position; vObjN = normal;`;

const FRAGMENT_PARS = `
uniform sampler2D livery; uniform vec3 team, accent; uniform float flakes;
varying vec4 vPaint; varying float vOcc; varying vec3 vObj; varying vec3 vObjN;
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
float hash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// Tilts the normal by a procedural height, like three's bump map.
vec3 bump(vec3 n, vec3 p, float h, float side) {
  vec3 sx = dFdx(p), sy = dFdy(p), a = cross(sy, n), b = cross(n, sx);
  float d = dot(sx, a) * side;
  return normalize(abs(d) * n - sign(d) * (dFdx(h) * a + dFdy(h) * b));
}
// 2x2 twill. x: tow height, y: 1 on the warp; fades out before it can alias.
vec3 twill(vec3 p, vec3 n) {
  vec3 w = abs(n);
  vec2 u = (w.y > w.x && w.y > w.z ? p.xz : w.x > w.z ? p.zy : p.xy) / .62;
  vec2 c = floor(u), f = fract(u) - .5;
  float warp = step(mod(c.x + c.y, 4.), 1.5);
  float h = 1. - 4. * (warp > .5 ? f.x * f.x : f.y * f.y);
  vec2 fw = fwidth(u);
  return vec3(h, warp, 1. - smoothstep(.25, .8, max(fw.x, fw.y)));
}
// Shut lines of the bodywork: 1 inside the gap.
float seam(float d) { float w = max(fwidth(d), .001); return (1. - smoothstep(.14, .14 + w, abs(d))) * min(1., .5 / w); }
// Quarter-turn fasteners on both sides of a shut line, every 7 cm.
float bolts(float d, float along) {
  float r = length(vec2(abs(d) - 1.5, mod(along, 7.) - 3.5)), w = max(fwidth(r), .001);
  return (1. - smoothstep(.34, .34 + w, r)) * min(1., .5 / w);
}
`;

// Same livery projection as the current shader: side views for the flanks, top
// view for the upper faces.
const COLOR = `
float id = vPaint.a, rough = .3, metal = 0., coat = 1., weave = 0., gap = 0., stud = 0.;
vec3 O = vObj, objN = normalize(vObjN) * (gl_FrontFacing ? 1. : -1.);
vec3 base = lin(vPaint.rgb);
#ifdef KIND_PAINT
if (id < 3.5) {
  float sx = id > 1.5 && abs(O.x) > 30. && abs(objN.x) > .3 ? objN.x : O.x;
  float zl = O.z < -190. ? -190. + (O.z + 190.) * .79 : O.z;
  if (id < 1.5 && abs(O.x) < 32. && O.y < 50. && O.z < 14.) zl = min(zl, -41.);
  float z = (zl + 256.) / 512.;
  float up = id > 2.5 ? 1. : id > 1.5 ? 0. : smoothstep(.60, .74, objN.y) * (O.y < 66. && O.z > -36. ? 0. : 1.);
  float xl = id < 1.5 && O.z < -179. ? clamp(O.x, -11.4, 11.4) : O.x;
  vec3 t = texture2D(livery, vec2(z, (xl + 64.) * 4. / 2048.)).rgb;
  vec3 s = texture2D(livery, vec2(z, (512. + (112. - clamp(O.y, .5, 111.5)) * 4. + (sx > 0. ? 0. : 448.)) / 2048.)).rgb;
  base = mix(s, t, up);
  metal = flakes;
  rough = .38;
  if ((id > 2.5 || id < 1.5) && objN.y < -.35 && (id > 2.5 || O.y < 30.) || id > 2.5 && O.y < 30. && abs(O.x) < 13.) {
    base = lin(vec3(.13)); metal = 0.; rough = .5; coat = .4; weave = 1.;
  }
  if (id < 1.5) {
    float along = abs(objN.y) > .7 ? O.x : O.y;
    if (abs(O.x) < 30. && O.z < -150.) { gap = seam(O.z + 181.); stud = bolts(O.z + 181., along); }
    if (O.z > 20. && O.y > 24.) { gap = max(gap, seam(O.z - 76.)); stud = max(stud, bolts(O.z - 76., along)); }
  }
} else if (id > 11.5) {
  base = texture2D(livery, vec2((O.z + 256.) / 512., (1408. + (48. - clamp(O.y, .5, 47.5)) * 4. + (sign(abs(O.x) > 30. && abs(objN.x) > .3 ? objN.x : O.x) > 0. ? 0. : 192.)) / 2048.)).rgb;
} else if (id > 8.5) {
  base = O.y > 70. && O.y < 92. && abs(O.x) < 2.4 && objN.y > .2 ? mix(team, vec3(.002), .25) : O.y < 72. ? lin(vec3(.05, .055, .065)) : accent;
}
else if (abs(O.x) > 88. && min(vPaint.r, vPaint.b) > .85) base = lin(vec3(.86, .07, .09)); // soft tyre marking
base *= 1. - .92 * gap; coat *= 1. - gap;
base = mix(base, vec3(.32), stud); metal = mix(metal, 1., stud); rough = mix(rough, .35, stud);
#endif
#ifdef KIND_CARBON
base = mix(base, vec3(dot(base, vec3(.33))), .8) * .8 + .003;
rough = .4; weave = 1.;
#endif
#ifdef KIND_RUBBER
// Fine grain everywhere, plus the scrubbed rings of a used tread.
float tread = smoothstep(.75, .95, 1. - abs(objN.x));
float grain = noise(O * 9.) * .6 + noise(O * 23.) * .4;
float scrub = noise(vec3(O.x * 2.6, O.yz * .05));
base = lin(vec3(.115, .115, .12)) * mix(1., .8 + .55 * scrub, tread) * (.85 + .3 * grain);
rough = mix(.62, .86 - .12 * scrub, tread);
// Moulded ribs of the sidewall, by distance to the axle.
float axle = length(O.yz - vec2(35.6, O.z < 10. ? -160. : 180.));
float ribs = (1. - tread) * (smoothstep(.18, .05, abs(axle - 25.4)) + smoothstep(.18, .05, abs(axle - 31.4)) + .18 * smoothstep(32., 32.3, axle) * smoothstep(34.4, 34.1, axle) * step(.5, fract(atan(O.y - 35.6, O.z - (O.z < 10. ? -160. : 180.)) * 28.65)));
base *= 1. + .35 * ribs;
#endif
#ifdef KIND_PLAIN
if (id < 6.5) { base *= abs(O.x) > 60. && O.y < 72. ? 2.2 : 1.; metal = 1.; rough = .3 + .12 * noise(O * vec3(1., 6., 6.)); }
else if (id < 8.5) { totalEmissiveRadiance = base * 1.3; base *= .1; }
else { rough = .8; }
#endif
#ifdef KIND_GLASS
rough = .06;
#endif
vec3 tow = vec3(0.);
if (weave > .5) {
  tow = twill(O, objN);
  float tone = mix(1., mix(.62, 1.5, tow.y) * (.7 + .4 * tow.x), tow.z);
  base *= tone;
}
diffuseColor.rgb = base;
`;

const NORMAL = `
float side = 1.;
#ifdef KIND_RUBBER
float grainFade = 1. - smoothstep(.03, .14, length(fwidth(O)));
normal = bump(normal, -vViewPosition, grain * .035 * grainFade + ribs * .1, side);
#endif
if (weave > .5) normal = bump(normal, -vViewPosition, tow.x * .02 * tow.z, side);
`;

// Three has no per-vertex occlusion, so the baked one goes in here.
const occlude = (amount) => `
float occ = ${amount};
float so = clamp(pow(saturate(dot(geometryNormal, geometryViewDir)) + occ, exp2(-16. * material.roughness - 1.)) - 1. + occ, 0., 1.);
reflectedLight.indirectDiffuse *= occ;
reflectedLight.indirectSpecular *= so;
#ifdef USE_CLEARCOAT
clearcoatSpecularIndirect *= occ;
#endif
`;
const OCCLUSION = occlude("mix(clamp(vOcc * 1.35, 0., 1.), 1., .04)");

/** Applies the occlusion that model-occlusion.mjs baked into an external model. */
function shaded(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.shade = { value: MODEL_SHADE };
    shader.vertexShader = shader.vertexShader.replace(
      "void main() {",
      "attribute float _ao; varying float vOcc;\nvoid main() {\nvOcc = _ao;",
    );
    // The file stores square roots.
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "uniform float shade; varying float vOcc;\nvoid main() {")
      .replace(
        "#include <aomap_fragment>",
        occlude("mix(1., clamp(vOcc * vOcc * 1.35, 0., 1.), shade)"),
      );
  };
  material.customProgramCacheKey = () => "shaded";
}

const GROUND = `
uniform vec3 team; varying vec3 vP;
void main() {
  vec2 q = abs(vP.xz - vec2(0., -10.)) - vec2(58., 208.);
  float under = (1. - smoothstep(-6., 60., length(max(q, 0.)))) * .72;
  vec2 w = vec2(abs(vP.x) - 79., min(abs(vP.z + 160.), abs(vP.z - 180.)));
  float tyre = (1. - smoothstep(4., 30., length(max(abs(w) - vec2(12., 4.), 0.)))) * .9;
  float a = max(under, tyre), R = length(vP.xz);
  float ring = (1. - smoothstep(0., 1.4, abs(R - 310.))) * .38;
  float disc = (1. - smoothstep(120., 420., R)) * .085;
  gl_FragColor = vec4(team * (ring + disc) * (1. - a), max(a * (1. - smoothstep(300., 400., R)), ring * .5 + disc));
}`;

/** Photo studio: overhead softboxes and side strips in a dark room. */
function studio() {
  const scene = new THREE.Scene();
  const room = new THREE.Mesh(
    new THREE.SphereGeometry(50, 32, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader:
        "varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:
        "varying vec3 d;void main(){float y=normalize(d).y;vec3 c=mix(vec3(.035,.036,.04),vec3(.15,.155,.17),smoothstep(-.05,.9,y));c+=vec3(.16,.17,.20)*exp(-abs(y-.04)*14.);gl_FragColor=vec4(c,1.);}",
    }),
  );
  scene.add(room);
  const panel = (w, h, at, power, tint = 0xffffff) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(tint).multiplyScalar(power),
        side: THREE.DoubleSide,
      }),
    );
    m.position.set(...at);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  // Overhead strips: the long highlights along the top of the car.
  panel(48, 3, [7, 13, 0], 9, 0xfff6ea);
  panel(48, 2.5, [-8, 12, 0], 7, 0xeef3ff);
  // Low walls of light: they draw the flanks, wheels and endplates.
  for (const side of [-1, 1]) {
    panel(40, 1.8, [side * 24, 9, 0], 6);
    panel(44, 5, [side * 24, 2.2, 0], 0.32);
  }
  panel(22, 3, [0, 8, -26], 4);
  panel(30, 5, [0, 2, -26], 0.3);
  panel(22, 4, [0, 8, 26], 4);
  return scene;
}

export function carMeshes(key, names = GROUPS) {
  const groups = buildCar(key, LIVERIES[key]);
  const kindOf = [];
  Object.entries(KINDS).forEach(([kind, { ids }]) =>
    ids.forEach((id) => (kindOf[id] = kind)),
  );
  return names.flatMap((name) => {
    const s = groups[name];
    const attributes = {
      position: new THREE.BufferAttribute(new Float32Array(s.p), 3),
      normal: new THREE.BufferAttribute(new Float32Array(s.n), 3),
      paint: new THREE.BufferAttribute(new Float32Array(s.c), 4),
      occlusion: new THREE.BufferAttribute(
        Float32Array.from(s.b, (b) => AO_VALUES[b]),
        1,
      ),
    };
    const byKind = {};
    for (let i = 0; i < s.i.length; i += 3)
      (byKind[kindOf[Math.round(s.c[s.i[i] * 4 + 3])]] ??= []).push(
        s.i[i],
        s.i[i + 1],
        s.i[i + 2],
      );
    return Object.entries(byKind).map(([kind, index]) => {
      const geometry = new THREE.BufferGeometry();
      for (const a in attributes) geometry.setAttribute(a, attributes[a]);
      geometry.setIndex(index);
      return { name, kind, geometry };
    });
  });
}

export class ThreeCar {
  constructor(canvas, { dpr = 2 } = {}) {
    this.canvas = canvas;
    this.dpr = dpr;
    const r = (this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    }));
    r.toneMapping = THREE.CustomToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    // Only the flaps move relative to the light: one shadow pass per livery,
    // then one per openFlaps().
    r.shadowMap.autoUpdate = false;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      THREE.MathUtils.radToDeg(0.48),
      1,
      60,
      4000,
    );
    const pmrem = new THREE.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(studio(), 0, 0.1, 100, {
      size: 512,
    }).texture;
    this.scene.environmentIntensity = 0.95;
    const key = (this.key = new THREE.DirectionalLight(0xfff4e6, 1.9));
    key.position.copy(KEY_LIGHT).multiplyScalar(700);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 3;
    key.shadow.normalBias = 0.8;
    key.shadow.bias = -0.0004;
    Object.assign(key.shadow.camera, {
      left: -310,
      right: 310,
      top: 310,
      bottom: -310,
      near: 250,
      far: 1150,
    });
    this.scene.add(key);

    this.uniforms = {
      livery: { value: null },
      team: { value: new THREE.Color() },
      accent: { value: new THREE.Color() },
      flakes: { value: 0 },
    };
    this.materials = {};
    for (const kind in KINDS) {
      const { ids, ...look } = KINDS[kind];
      const m = new THREE.MeshPhysicalMaterial({
        side: THREE.DoubleSide,
        ...look,
      });
      m.defines[`KIND_${kind.toUpperCase()}`] = "";
      m.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, this.uniforms);
        shader.vertexShader = shader.vertexShader.replace(
          "void main() {",
          VERTEX_PARS,
        );
        shader.fragmentShader = shader.fragmentShader
          .replace("void main() {", `${FRAGMENT_PARS}\nvoid main() {`)
          .replace("#include <color_fragment>", COLOR)
          .replace(
            "#include <roughnessmap_fragment>",
            "float roughnessFactor = rough;",
          )
          .replace(
            "#include <metalnessmap_fragment>",
            "float metalnessFactor = metal;",
          )
          .replace("#include <normal_fragment_maps>", NORMAL)
          .replace(
            "#include <lights_physical_fragment>",
            "#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= coat;\n#endif",
          )
          .replace("#include <aomap_fragment>", OCCLUSION);
      };
      m.customProgramCacheKey = () => kind;
      this.materials[kind] = m;
    }

    const plane = new THREE.PlaneGeometry(840, 840).rotateX(-Math.PI / 2);
    const contact = new THREE.Mesh(
      plane,
      new THREE.ShaderMaterial({
        uniforms: { team: this.uniforms.team },
        vertexShader:
          "varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader: GROUND,
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
      }),
    );
    const cast = new THREE.Mesh(
      plane,
      new THREE.ShadowMaterial({ opacity: 0.45, depthWrite: false }),
    );
    cast.receiveShadow = true;
    cast.renderOrder = -1;
    contact.renderOrder = -2;
    this.scene.add(contact, cast);
    this.car = new THREE.Group();
    this.scene.add(this.car);
  }

  /** `livery` is the canvas painted by the current viewer. */
  paint(key, livery, accent, team) {
    this.car.children.forEach((mesh) => mesh.geometry?.dispose());
    this.car.clear();
    for (const { kind, geometry } of carMeshes(key)) {
      const mesh = new THREE.Mesh(geometry, this.materials[kind]);
      mesh.castShadow = mesh.receiveShadow = true;
      this.car.add(mesh);
    }
    this.car.add((this.details ??= carDetails()));
    this.uniforms.livery.value?.dispose();
    const t = (this.uniforms.livery.value = new THREE.CanvasTexture(livery));
    t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = false;
    t.anisotropy = 8;
    this.uniforms.accent.value.set(accent);
    this.uniforms.team.value.set(team);
    this.uniforms.flakes.value = LIVERIES[key].fl || 0;
    this.renderer.shadowMap.needsUpdate = true;
  }

  /**
   * Shows an external GLB in the same studio, brought to the size of our car:
   * centred, wheels on the ground, nose towards -z. `turn` adds half a turn;
   * `flaps` are the zones that openFlaps() moves.
   */
  async load(buffer, { turn = false, flaps = [] } = {}) {
    const { scene: model } = await new GLTFLoader()
      // Files must be quantized, not meshopt: the CSP forbids WebAssembly.
      // Images through <img>: the app's CSP forbids fetching blob: URLs.
      .register((parser) => {
        parser.textureLoader = new THREE.TextureLoader();
        return { name: "img-textures" };
      })
      .parseAsync(buffer, "");
    const holder = new THREE.Group();
    holder.add(model);
    const size = () => new THREE.Box3().setFromObject(holder);
    let box = size(),
      extent = box.getSize(new THREE.Vector3());
    holder.rotation.y = extent.x > extent.z ? -Math.PI / 2 : Math.PI;
    if (turn) holder.rotation.y += Math.PI;
    holder.scale.setScalar(CAR_LENGTH / Math.max(extent.x, extent.z));
    box = size();
    const middle = box.getCenter(new THREE.Vector3());
    holder.position.set(-middle.x, -box.min.y, -middle.z);
    holder.updateMatrixWorld(true);
    // With named tyres, match our axles (z = -160 and 180), which also places
    // the contact shadows.
    const tyres = new THREE.Box3();
    model.traverse((mesh) => {
      if (/tread|tyre|sidewall/i.test(mesh.material?.name)) tyres.expandByObject(mesh, true);
    });
    if (!tyres.isEmpty()) {
      const t = tyres.getSize(new THREE.Vector3()),
        k = 340 / (t.z - t.y);
      holder.scale.multiplyScalar(k);
      holder.position.multiplyScalar(k);
      holder.position.y = -(tyres.min.y - holder.position.y / k) * k;
      holder.position.z += -160 - (tyres.min.z + t.y / 2) * k;
    }
    let triangles = 0;
    model.traverse((mesh) => {
      if (!mesh.isMesh) return;
      mesh.castShadow = mesh.receiveShadow = true;
      triangles += (mesh.geometry.index ?? mesh.geometry.attributes.position).count / 3;
      if (/paint|livery/i.test(mesh.material.name))
        Object.assign(mesh.material, {
          clearcoat: 1,
          clearcoatRoughness: 0.03,
          specularIntensity: 0.25,
          metalness: Math.min(mesh.material.metalness, 0.15),
          roughness: 0.38,
        });
      // Absent from the files made before the bake: they show as they did.
      if (mesh.geometry.attributes._ao) shaded(mesh.material);
      for (const key of ["map", "normalMap", "roughnessMap", "metalnessMap"])
        if (mesh.material[key]) mesh.material[key].anisotropy = 8;
    });
    this.model = model;
    this.car.clear();
    this.car.add(holder);
    holder.updateMatrixWorld(true);
    this.flapTint = { value: 0 };
    this.flaps = cutFlaps(model, this.car, flaps, this.flapTint);
    this.renderer.shadowMap.needsUpdate = true;
    return { triangles, size: box.getSize(new THREE.Vector3()).toArray() };
  }

  /** From 0, closed, to 1. */
  openFlaps(amount) {
    for (const { hinge, angle } of this.flaps) hinge.rotation.x = angle * amount;
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Same camera as Car3D.mat(). */
  draw({ yaw, pitch, dist, tx = 0, ty = 30, tz = 0 }) {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(2.5, Math.max(this.dpr, window.devicePixelRatio));
    if (this.w !== w || this.h !== h) {
      this.w = w;
      this.h = h;
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    const D = dist * 1050 * Math.max(1, (1.42 * h) / w),
      flat = Math.cos(pitch);
    this.camera.position.set(
      tx + D * Math.sin(yaw) * flat,
      ty + D * Math.sin(pitch),
      tz - D * Math.cos(yaw) * flat,
    );
    this.camera.lookAt(tx, ty, tz);
    this.renderer.render(this.scene, this.camera);
  }
}
