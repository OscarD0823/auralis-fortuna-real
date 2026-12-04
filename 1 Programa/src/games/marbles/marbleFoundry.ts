import * as THREE from "three";
import type { MarbleTrack } from "./marbleRaceEngine";

export const marbleYards = {
  easy: { title: "Cantera de cobre", backdrop: 0x50483b, rock: 0x8c7e67, concrete: 0x9a9179, metal: 0x425756, trim: 0xb88356, plant: 0x6c7755 },
  medium: { title: "Taller de fundición", backdrop: 0x39454a, rock: 0x65716b, concrete: 0x82867c, metal: 0x36575a, trim: 0xb3774e, plant: 0x627750 },
  hard: { title: "Paso de basalto", backdrop: 0x333946, rock: 0x646a77, concrete: 0x7b7770, metal: 0x455267, trim: 0xbe895b, plant: 0x626a56 },
} as const;

const grain = (index: number, salt: number) => THREE.MathUtils.euclideanModulo(Math.sin(index * 41.37 + salt * 28.93) * 8745.671, 1);

const material = (color: number, roughness = .87) => new THREE.MeshStandardMaterial({ color, roughness, metalness: .08 });

const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, surface: THREE.Material, x: number, y: number, z: number) => {
  const mesh = new THREE.Mesh(geometry, surface);
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
};

const block = (parent: THREE.Object3D, surface: THREE.Material, x: number, y: number, z: number, width: number, height: number, depth: number) =>
  add(parent, new THREE.BoxGeometry(width, height, depth), surface, x, y, z);

const createWorkshop = (yard: THREE.Group, x: number, y: number, z: number, turn: number, colors: typeof marbleYards[keyof typeof marbleYards]) => {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.y = turn;
  yard.add(group);
  const foundation = material(colors.concrete);
  const shell = material(colors.metal);
  const roof = material(0x45494b);
  const trim = material(colors.trim);
  const glass = material(0xcdbf90, .5);
  block(group, foundation, 0, .20, 0, 3.7, .4, 2.67);
  block(group, shell, 0, 1.29, 0, 3.35, 2.12, 2.32);
  for (const side of [-1, 1]) {
    block(group, roof, 0, 2.57, side * .65, 3.89, .16, 1.51).rotation.x = side * .30;
    block(group, trim, side * 1.62, 1.32, 1.18, .13, 2.05, .12);
    block(group, trim, side * 1.62, 1.32, -1.18, .13, 2.05, .12);
  }
  block(group, trim, 0, .72, 1.2, 3.22, .095, .06);
  for (let pane = -1; pane <= 1; pane += 1) {
    block(group, roof, pane * .89, 1.66, 1.18, .75, .64, .09);
    block(group, glass, pane * .89, 1.69, 1.233, .58, .41, .046);
    block(group, roof, pane * .89, 1.69, 1.264, .06, .42, .04);
  }
  for (let sheet = -4; sheet <= 4; sheet += 1) block(group, trim, sheet * .34, 1.4, -1.177, .044, 1.78, .06);
  add(group, new THREE.CylinderGeometry(.14, .21, 1.42, 8), trim, .92, 2.92, -.63);
  add(group, new THREE.CylinderGeometry(.29, .29, .13, 10), roof, .92, 3.68, -.63);
  return group;
};

const addReservoir = (yard: THREE.Group, x: number, y: number, z: number, theme: typeof marbleYards[keyof typeof marbleYards]) => {
  const pipe = material(theme.trim, .63);
  const frame = material(theme.metal, .76);
  const stone = material(theme.concrete);
  block(yard, stone, x, y + .149, z, 3.8, .31, 2.5);
  for (const side of [-1, 1]) {
    const center = x + side * .89;
    const cylinder = add(yard, new THREE.CylinderGeometry(.68, .78, 1.76, 16), frame, center, y + 1.27, z);
    cylinder.castShadow = true;
    add(yard, new THREE.ConeGeometry(.68, .43, 16), frame, center, y + 2.34, z);
    for (const level of [.6, 1.88]) add(yard, new THREE.TorusGeometry(.705, .055, 6, 21), pipe, center, y + level, z).rotation.x = Math.PI / 2;
    const elbow = new THREE.CatmullRomCurve3([new THREE.Vector3(center, y + 2.43, z), new THREE.Vector3(center, y + 2.98, z),
      new THREE.Vector3(center, y + 3.02, z + .74), new THREE.Vector3(center, y + 2.66, z + 1.1), new THREE.Vector3(center, y + .25, z + 1.18)]);
    add(yard, new THREE.TubeGeometry(elbow, 20, .095, 6, false), pipe, 0, 0, 0);
  }
};

export function addMarbleFoundry(scene: THREE.Scene, track: MarbleTrack, positions: readonly THREE.Vector3[], grit: THREE.CanvasTexture) {
  const palette = marbleYards[track.difficulty];
  const yard = new THREE.Group();
  yard.name = "Terraced foundry and service buildings";
  yard.scale.set(track.mapScale, 1, track.mapScale);
  scene.add(yard);
  const seed = track.signature.split("").reduce((sum, character) => sum + character.charCodeAt(0), 0);
  const guides = positions.filter((_, index) => index % 3 === 0);
  const clearance = (x: number, z: number) => {
    let nearest = Infinity;
    for (const point of guides) nearest = Math.min(nearest, Math.hypot(x - point.x / track.mapScale, z - point.z / track.mapScale));
    return nearest;
  };
  const elevation = (x: number, z: number, distance: number) => {
    const field = Math.sin(x * .26 + seed * .13) * Math.cos(z * .27) + Math.cos((x + z) * .57) * .26;
    const margin = THREE.MathUtils.smoothstep(distance, 1.8, 5.7);
    const edge = THREE.MathUtils.smoothstep(Math.hypot(x / 23.3, z / 18.8), .81, 1.21);
    const ridge = (track.difficulty === "hard" ? 1.85 : track.difficulty === "medium" ? 1.25 : .63) * margin;
    return -.91 + Math.floor(field * 5) / 5 * ridge - edge * 2.1;
  };

  const foundation = new THREE.PlaneGeometry(56, 44, 90, 72).rotateX(-Math.PI / 2);
  const vertices = foundation.attributes.position;
  const concrete = new THREE.Color(palette.concrete);
  const earth = new THREE.Color(palette.rock);
  const coloring = new THREE.Color();
  const colors: number[] = [];
  for (let index = 0; index < vertices.count; index += 1) {
    const x = vertices.getX(index);
    const z = vertices.getZ(index);
    const distance = clearance(x, z);
    vertices.setY(index, elevation(x, z, distance));
    const edge = THREE.MathUtils.smoothstep(distance, .85, 4.55);
    coloring.copy(concrete).lerp(earth, edge).multiplyScalar(.89 + grain(index, seed) * .19);
    colors.push(coloring.r, coloring.g, coloring.b);
  }
  foundation.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  foundation.computeVertexNormals();
  grit.repeat.set(18, 15);
  const ground = add(yard, foundation, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .97, map: grit, bumpMap: grit, bumpScale: .13 }), 0, 0, 0);
  ground.userData.cameraTerrain = true;
  const horizon = add(yard, new THREE.PlaneGeometry(130, 110), material(palette.backdrop), 0, -3.95, 0);
  horizon.rotation.x = -Math.PI / 2;
  horizon.userData.cameraTerrain = true;

  const gravel = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), material(0xffffff), 178);
  gravel.receiveShadow = true;
  const pose = new THREE.Object3D();
  const plant = new THREE.Color(palette.plant);
  let placed = 0;
  for (let item = 0; item < 370 && placed < gravel.count; item += 1) {
    const x = (grain(item, seed + 1) - .5) * 48;
    const z = (grain(item, seed + 2) - .5) * 34;
    const distance = clearance(x, z);
    if (distance < 2.3 || Math.hypot(x / 24, z / 18) > 1.04) continue;
    const size = .13 + grain(item, seed + 4) ** 2 * .91;
    pose.position.set(x, elevation(x, z, distance) + size * .19, z);
    pose.scale.set(size, size * (.24 + grain(item, seed + 6) * .5), size * .7);
    pose.rotation.set(.28, grain(item, seed + 5) * Math.PI, .12);
    pose.updateMatrix();
    gravel.setMatrixAt(placed, pose.matrix);
    gravel.setColorAt(placed, coloring.copy(item % 4 === 0 ? plant : earth).multiplyScalar(.73 + grain(item, seed + 7) * .57));
    placed += 1;
  }
  gravel.count = placed;
  yard.add(gravel);

  const metal = material(palette.metal);
  const trim = material(palette.trim);
  for (const side of [-1, 1]) {
    const x = side * 14.6;
    const trackside = new THREE.CatmullRomCurve3([new THREE.Vector3(x * .96, -.6, -10.6), new THREE.Vector3(x, -.48, -6.5),
      new THREE.Vector3(x, -.48, 5.7), new THREE.Vector3(x * .96, -.62, 10.5)]);
    add(yard, new THREE.TubeGeometry(trackside, 34, .10, 8, false), trim, 0, 0, 0);
    for (let pylon = -2; pylon <= 2; pylon += 1) {
      const z = pylon * 4.15;
      block(yard, metal, x, -.69, z, .34, .32, .52);
      block(yard, trim, x, -.57, z, .47, .13, .27);
    }
  }

  const serviced = [[-12.7, -7.1], [11.6, 7.6], [11.8, -8.1], [-11.9, 8.2], [-1.4, -9.4], [1.2, 8.8]] as const;
  const empty = serviced.filter(([x, z]) => clearance(x, z) > 2.95);
  const sites = empty.length >= 2 ? empty : [[-15.5, -8.5], [15.5, 8.5]] as const;
  const [first, second, third] = sites;
  createWorkshop(yard, first[0], elevation(first[0], first[1], clearance(first[0], first[1])), first[1], Math.PI * .12, palette);
  addReservoir(yard, second[0], elevation(second[0], second[1], clearance(second[0], second[1])), second[1], palette);
  if (third) createWorkshop(yard, third[0], elevation(third[0], third[1], clearance(third[0], third[1])), third[1], -Math.PI * .15, palette);
};
