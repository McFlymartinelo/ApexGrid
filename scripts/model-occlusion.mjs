/**
 * Bakes the ambient occlusion of an external car into its .glb, as one `_AO`
 * byte per vertex read by studio.mjs. Baking a file again replaces its values.
 * car-models.mjs does it for new files; for those already in car-models/:
 *   npm run car:shade -- fer mer
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Matrix3, Matrix4, Quaternion, Vector3 } from "three";

/** Directions the light comes from, and depth map size seen from each. */
const DIRECTIONS = 160;
const SIZE = 1024;
/** Light bounced by the ground, against 1 from above. */
const GROUND = 0.45;
/** Gap, for a car 520 long, under which a surface does not shade itself. */
const BIAS = 1.2;

const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const FLOAT = 5126;
const BYTE = 5121;
const READERS = {
  5120: ["getInt8", 1, 127],
  5121: ["getUint8", 1, 255],
  5122: ["getInt16", 2, 32767],
  5123: ["getUint16", 2, 65535],
  5125: ["getUint32", 4, 1],
  [FLOAT]: ["getFloat32", 4, 1],
};
const WIDTH = { SCALAR: 1, VEC3: 3 };

function parse(glb) {
  const length = glb.readUInt32LE(12);
  const bin = 20 + length;
  return {
    json: JSON.parse(glb.subarray(20, bin).toString()),
    bin: glb.subarray(bin + 8, bin + 8 + glb.readUInt32LE(bin)),
  };
}

function serialize(json, bin) {
  const pad = (buffer, fill) =>
    Buffer.concat([buffer, Buffer.alloc((4 - (buffer.length % 4)) % 4, fill)]);
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32LE(data.length, 0);
    head.writeUInt32LE(type, 4);
    return Buffer.concat([head, data]);
  };
  const body = Buffer.concat([
    chunk(JSON_CHUNK, pad(Buffer.from(JSON.stringify(json)), 0x20)),
    chunk(BIN_CHUNK, pad(bin, 0)),
  ]);
  const head = Buffer.from("glTF\0\0\0\0\0\0\0\0", "latin1");
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + body.length, 8);
  return Buffer.concat([head, body]);
}

function read({ json, bin }, id) {
  const { bufferView, byteOffset = 0, componentType, normalized, count, type } = json.accessors[id];
  const view = json.bufferViews[bufferView];
  const [get, bytes, top] = READERS[componentType];
  const width = WIDTH[type];
  const stride = view.byteStride ?? bytes * width;
  const data = new DataView(bin.buffer, bin.byteOffset + (view.byteOffset ?? 0) + byteOffset);
  const out = new Float64Array(count * width);
  for (let i = 0; i < count; i++)
    for (let k = 0; k < width; k++) {
      const v = data[get](i * stride + k * bytes, true);
      out[i * width + k] = normalized ? Math.max(-1, v / top) : v;
    }
  return out;
}

/** Every primitive in world space. */
function surfaces(file) {
  const { json } = file;
  const found = [];
  const visit = (id, parent) => {
    const node = json.nodes[id];
    const world = new Matrix4();
    if (node.matrix) world.fromArray(node.matrix);
    else
      world.compose(
        new Vector3(...(node.translation ?? [0, 0, 0])),
        new Quaternion(...(node.rotation ?? [0, 0, 0, 1])),
        new Vector3(...(node.scale ?? [1, 1, 1])),
      );
    world.premultiply(parent);
    for (const primitive of json.meshes[node.mesh]?.primitives ?? []) {
      const position = read(file, primitive.attributes.POSITION);
      const normal = read(file, primitive.attributes.NORMAL);
      const turn = new Matrix3().getNormalMatrix(world);
      const v = new Vector3();
      for (let i = 0; i < position.length; i += 3) {
        v.fromArray(position, i).applyMatrix4(world).toArray(position, i);
        v.fromArray(normal, i).applyMatrix3(turn).normalize().toArray(normal, i);
      }
      const material = json.materials?.[primitive.material] ?? {};
      found.push({
        primitive,
        position,
        normal,
        index: read(file, primitive.indices),
        // Glass and decals receive the shade without casting any.
        casts: material.alphaMode !== "BLEND",
        doubleSided: material.doubleSided === true,
      });
    }
    node.children?.forEach((child) => visit(child, world));
  };
  json.scenes[json.scene ?? 0].nodes.forEach((id) => visit(id, new Matrix4()));
  return found;
}

/** Depth map of the triangles, in map pixels: the nearest to the light wins. */
function drawDepth(depth, q, index) {
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const ax = q[a], ay = q[a + 1], bx = q[b], by = q[b + 1], cx = q[c], cy = q[c + 1];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-6) continue;
    const x0 = Math.ceil(Math.min(ax, bx, cx) - 0.5), x1 = Math.floor(Math.max(ax, bx, cx) - 0.5);
    const y0 = Math.ceil(Math.min(ay, by, cy) - 0.5), y1 = Math.floor(Math.max(ay, by, cy) - 0.5);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const X = x + 0.5, Y = y + 0.5;
        const u = ((bx - X) * (cy - Y) - (by - Y) * (cx - X)) / area;
        const v = ((cx - X) * (ay - Y) - (cy - Y) * (ax - X)) / area;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const z = u * q[a + 2] + v * q[b + 2] + (1 - u - v) * q[c + 2];
        if (z > depth[y * SIZE + x]) depth[y * SIZE + x] = z;
      }
  }
}

/** Share of the ambient light reaching each vertex, from 0 to 1. */
function occlusion(parts) {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (const { position } of parts)
    for (let i = 0; i < position.length; i++) {
      low[i % 3] = Math.min(low[i % 3], position[i]);
      high[i % 3] = Math.max(high[i % 3], position[i]);
    }
  const middle = low.map((v, k) => (v + high[k]) / 2);
  const span = low.map((v, k) => high[k] - v);
  const bias = (BIAS * Math.max(...span)) / 520;
  // Room for the offset along the normal on every side.
  const scale = SIZE / (Math.hypot(...span) + 8 * bias);
  for (const part of parts) {
    const count = part.position.length / 3;
    part.projected = new Float32Array(part.position.length);
    // Light received and receivable: front of the surface, then back.
    part.light = [0, 1, 2, 3].map(() => new Float32Array(count));
  }

  const depth = new Float32Array(SIZE * SIZE);
  const a = new Vector3(), b = new Vector3(), d = new Vector3();
  for (let n = 0; n < DIRECTIONS; n++) {
    const height = 1 - (2 * (n + 0.5)) / DIRECTIONS;
    const flat = Math.sqrt(1 - height * height), turn = n * 2.399963;
    d.set(flat * Math.cos(turn), height, flat * Math.sin(turn));
    a.set(...(Math.abs(d.y) > 0.9 ? [1, 0, 0] : [0, 1, 0])).cross(d).normalize();
    b.crossVectors(d, a);
    const power = height > 0 ? 1 : GROUND;
    depth.fill(-Infinity);
    for (const { position, projected, index, casts } of parts) {
      for (let i = 0; i < position.length; i += 3) {
        const x = position[i] - middle[0], y = position[i + 1] - middle[1], z = position[i + 2] - middle[2];
        projected[i] = (x * a.x + y * a.y + z * a.z) * scale + SIZE / 2;
        projected[i + 1] = (x * b.x + y * b.y + z * b.z) * scale + SIZE / 2;
        projected[i + 2] = x * d.x + y * d.y + z * d.z;
      }
      if (casts) drawDepth(depth, projected, index);
    }
    for (const { normal, projected, light, doubleSided } of parts)
      for (let i = 0; i < normal.length; i += 3) {
        const x = normal[i], y = normal[i + 1], z = normal[i + 2];
        const facing = x * d.x + y * d.y + z * d.z;
        const cosine = Math.abs(facing);
        if (cosine < 0.02 || (facing < 0 && !doubleSided)) continue;
        const side = facing < 0 ? 2 : 0;
        const away = facing < 0 ? -bias : bias;
        light[side + 1][i / 3] += cosine;
        const u = Math.floor(projected[i] + (x * a.x + y * a.y + z * a.z) * away * scale);
        const v = Math.floor(projected[i + 1] + (x * b.x + y * b.y + z * b.z) * away * scale);
        if (depth[v * SIZE + u] < projected[i + 2] + cosine * bias + bias)
          light[side][i / 3] += cosine * power;
      }
  }
  return parts.map(({ light: [front, frontMax, back, backMax] }) =>
    front.map((v, i) =>
      Math.max(frontMax[i] ? v / frontMax[i] : 0, backMax[i] ? back[i] / backMax[i] : 0),
    ),
  );
}

export function bakeOcclusion(path) {
  const file = parse(readFileSync(path));
  const { json } = file;
  const parts = surfaces(file);
  const values = occlusion(parts);

  let { bin } = file;
  parts.forEach(({ primitive }, n) => {
    // Vertex attributes are aligned on 4 bytes; the padding compresses away.
    const data = Buffer.alloc(values[n].length * 4);
    // Square root: more steps in the dark.
    values[n].forEach((v, i) => (data[i * 4] = Math.round(Math.sqrt(v) * 255)));
    const old = json.accessors[primitive.attributes._AO];
    if (old) {
      data.copy(bin, json.bufferViews[old.bufferView].byteOffset);
      return;
    }
    bin = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
    json.bufferViews.push({
      buffer: 0, byteOffset: bin.length, byteLength: data.length, byteStride: 4, target: 34962,
    });
    primitive.attributes._AO =
      json.accessors.push({
        bufferView: json.bufferViews.length - 1,
        componentType: BYTE, normalized: true, count: values[n].length, type: "SCALAR",
      }) - 1;
    bin = Buffer.concat([bin, data]);
  });
  json.buffers[0].byteLength = bin.length;
  writeFileSync(path, serialize(json, bin));
  return values;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const teams = process.argv.slice(2);
  if (!teams.length) throw new Error("Usage: npm run car:shade -- <team> [<team>...]");
  for (const team of teams) {
    bakeOcclusion(`car-models/${team}.glb`);
    console.log(`${team}: shaded`);
  }
}
