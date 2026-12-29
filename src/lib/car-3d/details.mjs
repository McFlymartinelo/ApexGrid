/**
 * Extra parts for our own car in the Three.js viewer: brake discs and calipers
 * seen through the spokes. They are separate meshes, so
 * geometry.mjs and its baked occlusion stay as they are.
 */
import * as THREE from "three";

/** Wheel centres, as in geometry.mjs once centred: x, z, half-width. */
const WHEELS = [
  { x: 80.6, z: -160, half: 14.25 },
  { x: 75.8, z: 180, half: 19 },
];
const AXLE_HEIGHT = 35.6;

/** Drilled carbon disc, drawn face on. */
function discTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 1024;
  const x = c.getContext("2d");
  x.translate(512, 512);
  x.fillStyle = "#3d3c3b";
  x.beginPath();
  x.arc(0, 0, 510, 0, 7);
  x.fill();
  // Pad wear: thin concentric rings.
  for (let r = 260; r < 505; r += 3) {
    x.strokeStyle = `rgba(${r % 2 ? 20 : 120},${r % 2 ? 20 : 118},${r % 2 ? 22 : 116},${0.05 + 0.12 * Math.abs(Math.sin(r * 1.7))})`;
    x.lineWidth = 2;
    x.beginPath();
    x.arc(0, 0, r, 0, 7);
    x.stroke();
  }
  x.fillStyle = "#050505";
  for (let i = 0; i < 48; i++)
    for (let k = 0; k < 4; k++) {
      const a = ((i + k * 0.25) / 48) * Math.PI * 2,
        r = 300 + k * 55;
      x.beginPath();
      x.arc(Math.cos(a) * r, Math.sin(a) * r, 9, 0, 7);
      x.fill();
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Slice of a ring, for the caliper. */
function arc(r0, r1, from, to, depth) {
  const s = new THREE.Shape();
  s.absarc(0, 0, r1, from, to, false);
  s.absarc(0, 0, r0, to, from, true);
  return new THREE.ExtrudeGeometry(s, {
    depth,
    bevelSize: 0.35,
    bevelThickness: 0.35,
    bevelSegments: 2,
    curveSegments: 20,
  });
}

export function carDetails({ caliper = "#A80F22" } = {}) {
  const group = new THREE.Group();
  const disc = new THREE.MeshPhysicalMaterial({
    map: discTexture(),
    roughness: 0.42,
    metalness: 0.35,
  });
  const edge = new THREE.MeshPhysicalMaterial({ color: 0x2a2927, roughness: 0.7 });
  const paint = new THREE.MeshPhysicalMaterial({
    color: caliper,
    roughness: 0.35,
    clearcoat: 0.8,
  });
  const titanium = new THREE.MeshPhysicalMaterial({
    color: 0x6f6a62,
    roughness: 0.32,
    metalness: 1,
  });
  const add = (geometry, material, parent) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const face = new THREE.RingGeometry(7.6, 16.4, 72),
    rim = new THREE.CylinderGeometry(16.4, 16.4, 3, 72, 1, true).rotateX(
      Math.PI / 2,
    ),
    bell = new THREE.CylinderGeometry(5.2, 7.8, 2.4, 40).rotateX(Math.PI / 2),
    clamp = arc(9.5, 17.6, -0.62, 0.62, 3.4),
    bolt = new THREE.CylinderGeometry(0.5, 0.5, 0.6, 6).rotateX(Math.PI / 2);
  // The texture covers the full disc, whatever the hole in the ring.
  const uv = face.attributes.uv,
    at = face.attributes.position;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, at.getX(i) / 32.8 + 0.5, at.getY(i) / 32.8 + 0.5);

  for (const w of WHEELS)
    for (const side of [-1, 1]) {
      const wheel = new THREE.Group();
      wheel.position.set(side * (w.x + w.half * 0.3), AXLE_HEIGHT, w.z);
      wheel.rotation.y = (side * Math.PI) / 2; // local +z points outwards
      add(face, disc, wheel);
      add(rim, edge, wheel).position.z = -1.5;
      add(bell, titanium, wheel).position.z = 0.4;
      // Behind the axle at the front, ahead of it at the rear.
      const back = (w.z < 0 ? 1 : -1) * -side;
      const c = new THREE.Group();
      c.rotation.z = back > 0 ? 0 : Math.PI;
      c.position.z = -1.6;
      add(clamp, paint, c);
      for (const a of [-0.45, 0, 0.45])
        add(bolt, titanium, c).position.set(
          Math.cos(a) * 15.4,
          Math.sin(a) * 15.4,
          3.9,
        );
      wheel.add(c);
      group.add(wheel);
    }
  return group;
}
