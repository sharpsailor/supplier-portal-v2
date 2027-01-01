// Draws the extra demo parts and writes them as .glb files: node scripts/make_models.mjs (from web/)
import { writeFileSync } from "node:fs";
import * as THREE from "three";

const out = new URL("../../api/models/", import.meta.url);
const colours = { steel: [0.55, 0.57, 0.6], dark: [0.18, 0.19, 0.21], brass: [0.75, 0.58, 0.25], blue: [0.1, 0.25, 0.65] };

const circle = (x, y, r, path = new THREE.Path()) => (path.absarc(x, y, r, 0, Math.PI * 2, false), path);
const ring = (count, radius, hole, offset = 0) =>
  Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2 + offset;
    return circle(Math.cos(a) * radius, Math.sin(a) * radius, hole);
  });
/** A flat outline with holes, given a thickness. */
function plate(outline, holes, depth) {
  outline.holes = holes;
  return new THREE.ExtrudeGeometry(outline, { depth, bevelEnabled: false, curveSegments: 48 }).translate(0, 0, -depth / 2);
}
const disc = (r, holes, depth) => plate(circle(0, 0, r, new THREE.Shape()), holes, depth);
const rod = (r, length, sides = 48) => new THREE.CylinderGeometry(r, r, length, sides).rotateX(Math.PI / 2);

function brake_disc() {
  const bolts = Array.from({ length: 5 }, (_, i) => {
    const a = (i / 5) * Math.PI * 2;
    return [`bolt_${i + 1}`, rod(0.07, 0.5, 6).translate(Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.1), "brass"];
  });
  return [
    ["friction_ring", disc(1, [circle(0, 0, 0.47), ...ring(18, 0.8, 0.045), ...ring(18, 0.63, 0.035, 0.17)], 0.14), "steel"],
    ["hub", disc(0.46, [circle(0, 0, 0.14), ...ring(5, 0.3, 0.07)], 0.34), "dark"],
    ...bolts,
  ];
}

function spur_gear() {
  const teeth = 20;
  const outline = new THREE.Shape();
  for (let i = 0; i < teeth * 4; i++) {
    const a = ((i + 0.5) / (teeth * 4)) * Math.PI * 2;
    const r = i % 4 < 2 ? 1 : 0.84; // two points on the tip, two in the gap
    outline[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
  }
  return [
    ["gear_wheel", plate(outline, [circle(0, 0, 0.2), ...ring(6, 0.52, 0.15)], 0.3), "steel"],
    ["collar", disc(0.3, [circle(0, 0, 0.2)], 0.55), "dark"],
    ["shaft", rod(0.195, 1.9), "brass"],
  ];
}

function bracket() {
  const rectangle = (w, h) =>
    new THREE.Shape([[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]].map(([x, y]) => new THREE.Vector2(x, y)));
  const holes = [[-0.65, 0.3], [0.65, 0.3], [-0.65, 0.95], [0.65, 0.95]].map(([x, y]) => circle(x, y, 0.1));
  const rib = () => {
    const triangle = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.85, 0), new THREE.Vector2(0, 0.8)]);
    return plate(triangle, [], 0.1).rotateY(-Math.PI / 2);
  };
  return [
    ["base_plate", plate(rectangle(1.8, 1.25), holes, 0.16).rotateX(Math.PI / 2), "blue"],
    ["upright", plate(rectangle(1.8, 1.2), [circle(0, 0.72, 0.3)], 0.16), "blue"],
    ["rib_left", rib().translate(-0.82, 0.08, 0.08), "steel"],
    ["rib_right", rib().translate(0.82, 0.08, 0.08), "steel"],
  ];
}

/** A .glb file: a JSON description followed by the numbers it points into. */
function glb(parts) {
  const json = { asset: { version: "2.0", generator: "make_models.mjs" }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [] };
  const chunks = [];
  let length = 0;
  const add = (array) => {
    json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: array.byteLength, target: 34962 });
    chunks.push(Buffer.from(array.buffer, array.byteOffset, array.byteLength));
    length += array.byteLength;
    return json.bufferViews.length - 1;
  };
  let triangles = 0;
  parts.forEach(([name, shape, colour], i) => {
    const geometry = shape.index ? shape.toNonIndexed() : shape;
    geometry.computeBoundingBox();
    const attributes = {};
    for (const [key, source] of [["POSITION", "position"], ["NORMAL", "normal"]]) {
      const array = geometry.attributes[source].array;
      attributes[key] = json.accessors.push({
        bufferView: add(array), componentType: 5126, count: array.length / 3, type: "VEC3",
        ...(source === "position" && { min: geometry.boundingBox.min.toArray(), max: geometry.boundingBox.max.toArray() }),
      }) - 1;
    }
    triangles += geometry.attributes.position.count / 3;
    json.materials.push({ name: colour, pbrMetallicRoughness: { baseColorFactor: [...colours[colour], 1], metallicFactor: 0.8, roughnessFactor: 0.4 } });
    json.meshes.push({ primitives: [{ attributes, material: i }] });
    json.nodes.push({ name, mesh: i });
    json.scenes[0].nodes.push(i);
  });
  json.buffers.push({ byteLength: length });
  let text = JSON.stringify(json);
  text += " ".repeat((4 - (text.length % 4)) % 4);
  const header = (...numbers) => Buffer.from(new Uint32Array(numbers).buffer);
  const file = Buffer.concat([
    header(0x46546c67, 2, 12 + 8 + text.length + 8 + length),
    header(text.length, 0x4e4f534a), Buffer.from(text),
    header(length, 0x004e4942), ...chunks,
  ]);
  return { file, triangles };
}

for (const [name, draw] of Object.entries({ brake_disc, spur_gear, bracket })) {
  const { file, triangles } = glb(draw());
  writeFileSync(new URL(`${name}.glb`, out), file);
  console.log(`${name}.glb ${(file.length / 1024).toFixed(0)} KB ${triangles} triangles`);
}
