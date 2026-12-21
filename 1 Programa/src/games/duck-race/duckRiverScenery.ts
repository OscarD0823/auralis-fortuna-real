import * as THREE from "three";
import { createConiferTier, createSurfaceTexture, sceneryNoise } from "../../shared/rendering/outdoorMaterials";
import type { DuckRacePlan } from "./duckRaceEngine";
import type { DuckRiverCourse, RiverPoint } from "./duckRiverCourse";

export const riverPalettes = {
  backwater: { backdrop: 0x284745, water: 0x287a75, shallows: 0x79a477, wet: 0x777058, earth: 0xb59e74, field: 0x7d885a, rock: 0x786e59, leaves: 0x536b44 },
  meanders: { backdrop: 0x243845, water: 0x266b7a, shallows: 0x72acab, wet: 0x59636a, earth: 0x96947a, field: 0x607957, rock: 0x7b8276, leaves: 0x496e53 },
  narrows: { backdrop: 0x343a48, water: 0x366a87, shallows: 0x83b2bf, wet: 0x6e6961, earth: 0xaf9a83, field: 0x887f67, rock: 0x867c79, leaves: 0x5b6e53 },
  delta: { backdrop: 0x294749, water: 0x237f80, shallows: 0x9ebd92, wet: 0x746f55, earth: 0xc0ad7a, field: 0x778a54, rock: 0x807b64, leaves: 0x506c37 },
  gorge: { backdrop: 0x36424c, water: 0x2b658e, shallows: 0x88b9bf, wet: 0x706966, earth: 0x9d8775, field: 0x79866c, rock: 0x817677, leaves: 0x496b59 },
} as const;

export const riverNoise = (index: number, salt: number) => THREE.MathUtils.euclideanModulo(Math.sin(index * 61.27 + salt * 29.23) * 43758.5453, 1);

export const riverMaterial = (color: number, roughness = .83) => new THREE.MeshStandardMaterial({ color, roughness, metalness: .02 });

export const riverMesh = <G extends THREE.BufferGeometry, M extends THREE.Material>(group: THREE.Object3D, geometry: G, material: M, x = 0, y = 0, z = 0) => {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
};

export const riverFrame = (parent: THREE.Object3D, point: RiverPoint) => {
  const group = new THREE.Group();
  group.position.set(point.x, point.y, point.z);
  group.rotation.y = Math.atan2(point.tx, point.tz);
  parent.add(group);
  return group;
};

export const riverSign = (message: string, plate = "#152f33", ink = "#fff0c8") => {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 72;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = plate;
    context.beginPath();
    context.roundRect(3, 4, 250, 64, 12);
    context.fill();
    context.strokeStyle = "#efe2b49c";
    context.lineWidth = 2;
    context.stroke();
    context.fillStyle = ink;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = "800 35px system-ui, sans-serif";
    context.fillText(message, 128, 36, 230);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, toneMapped: false }));
  sprite.renderOrder = 7;
  sprite.scale.set(9, 2.53, 1);
  return sprite;
};

const leafyCrown = () => {
  const geometry = new THREE.IcosahedronGeometry(1, 3);
  const attribute = geometry.attributes.position;
  for (let index = 0; index < attribute.count; index++) {
    const x = attribute.getX(index), y = attribute.getY(index), z = attribute.getZ(index);
    const cluster = .97 + Math.sin(x * 8.4 + y * 3.6) * Math.cos(z * 6.2) * .16 + sceneryNoise(x, z, 5) * .12;
    attribute.setXYZ(index, x * cluster, y * cluster, z * cluster);
  }
  geometry.computeVertexNormals();
  return geometry;
};

interface Plant {
  x: number;
  y: number;
  z: number;
  size: number;
  turn: number;
  color: THREE.Color;
}

const scatterMeshes = (scene: THREE.Scene, geometry: THREE.BufferGeometry, placements: readonly Plant[], proportions: readonly [number, number, number], castShadow = false) => {
  const mesh = new THREE.InstancedMesh(geometry, riverMaterial(0xffffff), placements.length);
  const pose = new THREE.Object3D();
  placements.forEach(({ x, y, z, size, turn, color }, index) => {
    pose.position.set(x, y, z);
    pose.rotation.y = turn;
    pose.scale.set(size * proportions[0], size * proportions[1], size * proportions[2]);
    pose.updateMatrix();
    mesh.setMatrixAt(index, pose.matrix);
    mesh.setColorAt(index, color);
  });
  mesh.receiveShadow = true;
  mesh.castShadow = castShadow;
  scene.add(mesh);
};

const gate = (scene: THREE.Scene, point: RiverPoint, finish: boolean, labelScale: number, combined = false) => {
  const frame = riverFrame(scene, point);
  const wooden = riverMaterial(0x71583f);
  const brass = riverMaterial(finish ? 0xe1bd73 : 0x74a4a0, .64);
  const chalk = riverMaterial(0xf1e1b6);
  const tar = riverMaterial(0x21393a);
  for (const side of [-1, 1]) {
    const outer = point.width * side * 1.05;
    riverMesh(frame, new THREE.BoxGeometry(.6, 3.7, .65), wooden, outer, 1.34, 0);
    riverMesh(frame, new THREE.BoxGeometry(.95, .22, .94), brass, outer, 3.14, 0);
    riverMesh(frame, new THREE.BoxGeometry(1.8, .24, 2.7), wooden, outer * 1.05, .24, 0);
    riverMesh(frame, new THREE.SphereGeometry(.3, 10, 6), chalk, outer, 3.43, 0);
  }
  riverMesh(frame, new THREE.BoxGeometry(point.width * 2.23, .29, .36), wooden, 0, 3.05, 0);
  if (finish) {
    for (let index = 0; index < 16; index += 1) {
      const unit = point.width / 8;
      for (const row of [-1, 1]) riverMesh(frame, new THREE.BoxGeometry(unit, .045, .23),
        (index % 2 === Number(row === -1)) ? chalk : tar, (index - 7.5) * unit, .035, row * .115);
    }
  } else {
    for (let index = -4; index <= 4; index += 1) riverMesh(frame, new THREE.SphereGeometry(.13, 8, 6), chalk, index * point.width * .205, .115, 0);
  }
  const sign = riverSign(combined ? "SALIDA / META" : finish ? "META" : "SALIDA");
  sign.scale.multiplyScalar(labelScale);
  sign.position.set(0, 4.45, 0);
  frame.add(sign);
};

const boardwalk = (scene: THREE.Scene, course: DuckRiverCourse, progress: number) => {
  const point = course.at(progress);
  const frame = riverFrame(scene, point);
  const slat = new THREE.BoxGeometry(.52, .15, 1.8);
  const wood = riverMaterial(0x8f6844);
  const washed = riverMaterial(0xb58b58);
  const woodDark = riverMaterial(0x594632);
  const extent = point.width + 2.15;
  const deckHeight = 2.25;
  for (let offset = -extent; offset <= extent; offset += .52) {
    riverMesh(frame, slat, Math.round(offset * 10) % 4 ? wood : washed, offset, deckHeight, 0);
  }
  for (const side of [-1, 1]) {
    riverMesh(frame, new THREE.BoxGeometry(extent * 2.06, .12, .13), woodDark, 0, deckHeight + .85, side * .93);
    for (let x = -extent; x <= extent + .1; x += extent / 3) riverMesh(frame, new THREE.BoxGeometry(.14, .93, .14), woodDark, x, deckHeight + .4, side * .9);
    for (const end of [-1, 1]) riverMesh(frame, new THREE.BoxGeometry(.34, 3.6, .34), woodDark, end * (point.width + .62), deckHeight - 1.64, side * .61);
  }
};

const addLanding = (scene: THREE.Scene, course: DuckRiverCourse, progress: number) => {
  const point = course.at(progress, -.98);
  const frame = riverFrame(scene, point);
  const wood = riverMaterial(0x8d6748);
  const worn = riverMaterial(0xa88356);
  const slat = new THREE.BoxGeometry(1.64, .15, .31);
  for (let board = -6; board <= 6; board += 1) riverMesh(frame, slat, board % 2 ? worn : wood, .32, .46, board * .31);
  for (const z of [-1.8, 1.8]) for (const x of [-.43, 1.16]) {
    riverMesh(frame, new THREE.CylinderGeometry(.115, .14, 1.1, 7), wood, x, .33, z);
  }
  for (const z of [-1.2, .92]) riverMesh(frame, new THREE.BoxGeometry(.46, .17, .095), worn, -.14, .62, z);
};

const millHouse = (scene: THREE.Scene, point: RiverPoint, floor: number, stone: boolean) => {
  const frame = riverFrame(scene, point);
  frame.position.y = floor;
  const siding = riverMaterial(stone ? 0xb4a591 : 0xae8a57);
  const roof = riverMaterial(stone ? 0x725d54 : 0x5e6557);
  const wood = riverMaterial(0x534438);
  const glass = riverMaterial(0xd8bf80, .55);
  riverMesh(frame, new THREE.BoxGeometry(5.7, .45, 4.8), wood, 0, -.05, 0);
  riverMesh(frame, new THREE.BoxGeometry(4.8, 3.5, 4), siding, 0, 1.74, 0);
  for (const side of [-1, 1]) {
    const roofSide = riverMesh(frame, new THREE.BoxGeometry(3.2, .24, 4.7), roof, side * 1.25, 4.13, 0);
    roofSide.rotation.z = -side * .42;
    for (const z of [-.96, .96]) riverMesh(frame, new THREE.BoxGeometry(.08, .92, .86), glass, side * 2.415, 2.18, z);
    riverMesh(frame, new THREE.BoxGeometry(.14, 3.48, .18), wood, side * 2.4, 1.74, 2.04);
  }
  for (let row = 1; row <= 6; row += 1) riverMesh(frame, new THREE.BoxGeometry(4.82, .045, .055), wood, 0, .45 + row * .44, 2.005);
  riverMesh(frame, new THREE.BoxGeometry(.87, 1.62, .13), wood, .35, .9, 2.055);
  riverMesh(frame, new THREE.BoxGeometry(.54, 1.78, .61), roof, 1.42, 4.25, -.96);

  const wheel = new THREE.Group();
  wheel.position.set(0, 1.65, 2.65);
  frame.add(wheel);
  riverMesh(wheel, new THREE.TorusGeometry(1.46, .105, 7, 26), wood);
  riverMesh(wheel, new THREE.CylinderGeometry(.26, .26, .42, 10), wood).rotation.x = Math.PI / 2;
  for (let blade = 0; blade < 10; blade += 1) {
    const angle = blade * Math.PI / 5;
    riverMesh(wheel, new THREE.BoxGeometry(.16, 1.35, .16), wood, Math.sin(angle) * .68, Math.cos(angle) * .68).rotation.z = -angle;
    riverMesh(wheel, new THREE.BoxGeometry(.49, .13, .61), siding, Math.sin(angle) * 1.45, Math.cos(angle) * 1.45).rotation.z = -angle;
  }
  return wheel;
};

export function addDuckLandscape(scene: THREE.Scene, course: DuckRiverCourse, race: DuckRacePlan) {
  const palette = riverPalettes[race.layout];
  const forks = race.forks;
  const expanded = Boolean(forks || race.circuit);
  const canyon = race.layout === "narrows" || race.layout === "gorge";
  const probeSamples = expanded ? course.waterSamples : [
    ...course.samples.filter((_, index) => index % 3 === 0 || index === course.samples.length - 1),
    ...[-.04, -.03, -.02, -.01, 1.009, 1.019, 1.028].map(progress => course.at(progress)),
  ];
  const riverWidth = Math.max(...probeSamples.map(point => Math.abs(point.x) + point.width)) * 2;
  const riverDepth = Math.max(...probeSamples.map(point => Math.abs(point.z) + point.width)) * 2;
  const width = expanded ? riverWidth + 144 : 186;
  const depth = race.distanceMeters ? Math.max(riverDepth + 142, riverWidth * .88 + 75) : expanded ? riverDepth + 142 : 133;
  const west = course.samples[0].x;
  const east = course.samples[course.samples.length - 1].x;
  const heightField = (x: number, z: number) => {
    let nearest = probeSamples[0];
    let best = Number.POSITIVE_INFINITY;
    for (const point of probeSamples) {
      const distanceSquared = (x - point.x) ** 2 + (z - point.z) ** 2;
      const distance = expanded ? Math.sqrt(distanceSquared) - point.width : distanceSquared;
      if (distance >= best) continue;
      best = distance;
      nearest = point;
    }
    const distanceFromWater = expanded ? best : Math.sqrt(best) - nearest.width;
    const upland = THREE.MathUtils.smoothstep(distanceFromWater, -.4, 4.7);
    const ridges = Math.sin(x * .163 - z * .083) * Math.cos(z * .21) + Math.sin(z * .43 + x * .04) * .33;
    const fieldBlend = expanded ? THREE.MathUtils.smoothstep(distanceFromWater, 2, 17) : 0;
    const groundProgress = THREE.MathUtils.clamp((x - west) / (east - west || 1), 0, 1);
    const groundLevel = race.circuit ? nearest.ground ?? nearest.y
      : fieldBlend > 0 ? THREE.MathUtils.lerp(nearest.y, course.at(groundProgress).y, fieldBlend) : nearest.y;
    const hill = fieldBlend * (1 + Math.sin(x * .058 + .6) * Math.cos(z * .069)) * (canyon ? 2.8 : 1.45);
    const height = groundLevel - .55 + hill + upland * (canyon ? 2.2 + ridges * 1.75 : 1.09 + ridges * .84);
    const rimDistance = expanded ? Math.max(Math.abs(x) / (width / 2), Math.abs(z) / (depth / 2)) : Math.hypot(x / 65, z / 46);
    const rim = THREE.MathUtils.smoothstep(rimDistance + .027 * Math.sin(x * .16 + z * .13), .86, 1.14);
    return { height: THREE.MathUtils.lerp(height, -2.8, rim), shore: distanceFromWater, rim };
  };

  const columns = expanded ? Math.min(264, Math.ceil(width / 1.24)) : 158;
  const rows = expanded ? Math.min(175, Math.ceil(depth / 1.24)) : 110;
  const terrain = new THREE.PlaneGeometry(width, depth, columns, rows).rotateX(-Math.PI / 2);
  const vertices = terrain.attributes.position;
  const color = new THREE.Color();
  const damp = new THREE.Color(palette.wet);
  const soil = new THREE.Color(palette.earth);
  const field = new THREE.Color(palette.field);
  const rock = new THREE.Color(palette.rock);
  const mossGreen = new THREE.Color(palette.leaves);
  const colors: number[] = [];
  for (let index = 0; index < vertices.count; index += 1) {
    const x = vertices.getX(index), z = vertices.getZ(index);
    const { height, shore, rim } = heightField(x, z);
    vertices.setY(index, height);
    const vegetation = THREE.MathUtils.smoothstep(shore, 1.2, 5.2);
    const moisture = Math.max(0, Math.sin(x * .19 + z * .08) * Math.cos(z * .22) + Math.sin(x * .083 - z * .13) * .28);
    color.copy(damp).lerp(soil, THREE.MathUtils.smoothstep(shore, -.9, 1.6))
      .lerp(field, vegetation).lerp(mossGreen, moisture * vegetation * .42).lerp(rock, rim * .92)
      .multiplyScalar(.84 + .29 * riverNoise(index, 8));
    colors.push(color.r, color.g, color.b);
  }
  terrain.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  terrain.computeVertexNormals();
  const texture = createSurfaceTexture("soil");
  texture.repeat.set(width / 5.2, depth / 5.2);
  riverMesh(scene, terrain, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .94, map: texture, bumpMap: texture, bumpScale: .23 }));
  if (course.closed) {
    const horizonSpan = Math.max(width, depth) * 4;
    const farSoil = texture.clone();
    farSoil.repeat.setScalar(horizonSpan / 5.2);
    const horizon = new THREE.PlaneGeometry(horizonSpan, horizonSpan).rotateX(-Math.PI / 2);
    riverMesh(scene, horizon, new THREE.MeshStandardMaterial({ color: rock.clone().lerp(field, .38), map: farSoil, roughness: .96 }), 0, -3.1, 0);
  }

  const rocks: Plant[] = [];
  const bushes: Plant[] = [];
  const trees: Plant[] = [];
  const pads: Plant[] = [];
  const reeds: Plant[] = [];
  const plantDensity = race.distanceMeters ? THREE.MathUtils.clamp(course.length / 220, .67, 1.50) : 1;
  for (let index = 0; index < (expanded ? 550 * plantDensity : 245); index += 1) {
    const progress = .022 + riverNoise(index, 11) * .944;
    const arm = course.armAt(progress, riverNoise(index, 45));
    const edge = course.at(progress, (index % 2 === 0 ? 1 : -1) * (1.01 + riverNoise(index, 12) * 1.18), arm);
    const fieldPoint = heightField(edge.x, edge.z);
    const size = .3 + riverNoise(index, 13) * 1.12;
    const placement = { x: edge.x, y: fieldPoint.height + size * .35, z: edge.z, size, turn: riverNoise(index, 14) * Math.PI,
      color: new THREE.Color(palette.rock).multiplyScalar(.76 + riverNoise(index, 15) * .5) };
    if (fieldPoint.shore < .38 || fieldPoint.rim > .69) continue;
    if (index % 4 === 0 && fieldPoint.shore > 2 && progress > .06 && progress < .94) {
      const treeSize = 1.9 + riverNoise(index, 17) * (canyon ? 1.7 : 2.65);
      trees.push({ ...placement, y: fieldPoint.height, size: treeSize, color: new THREE.Color(palette.leaves).multiplyScalar(.8 + riverNoise(index, 16) * .45) });
    } else if (index % 3 === 0) {
      bushes.push({ ...placement, color: new THREE.Color(palette.leaves).multiplyScalar(1.03 + riverNoise(index, 20) * .42) });
    } else {
      rocks.push(placement);
    }
  }
  for (let index = 0; index < (expanded ? 170 * plantDensity : 64); index += 1) {
    const progress = .027 + riverNoise(index, 25) * .94;
    const arm = course.armAt(progress, riverNoise(index, 46));
    const bank = course.at(progress, (index % 2 ? -1 : 1) * (.9 + riverNoise(index, 26) * .075), arm);
    pads.push({ x: bank.x, y: bank.y + .018, z: bank.z, size: .21 + riverNoise(index, 27) * .34, turn: riverNoise(index, 28) * Math.PI,
      color: new THREE.Color(0x7a9050).multiplyScalar(.86 + riverNoise(index, 29) * .39) });
    if (index % 2 === 0) {
      for (let blade = 0; blade < 5; blade += 1) {
        const at = progress + blade * .0011;
        const reed = course.at(at, (index % 4 ? -1 : 1) * (1.01 + blade * .027), course.armAt(at, riverNoise(index, 46)));
        if (expanded && heightField(reed.x, reed.z).shore < .02) continue;
        const height = .42 + riverNoise(index, blade + 32) * .53;
        reeds.push({ x: reed.x, y: reed.y + height * .21, z: reed.z, size: height, turn: blade * 1.3,
          color: new THREE.Color(blade % 2 ? 0x849052 : 0x5f794d) });
      }
    }
  }
  for (let index = 0; index < (expanded ? 350 * plantDensity : 122); index += 1) {
    const x = (riverNoise(index, 68) - .5) * (expanded ? width * .89 : 113);
    const z = (riverNoise(index, 69) - .5) * (expanded ? depth * .80 : 67);
    const terrainPoint = heightField(x, z);
    const grove = Math.cos(x * .071 + z * .126) * Math.sin(z * .119 - x * .078);
    if (terrainPoint.shore < 3.9 || terrainPoint.rim > .64 || riverNoise(index, 55) > .64 + grove * .34) continue;
    const size = 1.5 + riverNoise(index, 70) * 3.65;
    const placement = { x, y: terrainPoint.height, z, size, turn: index * 1.87,
      color: new THREE.Color(palette.leaves).multiplyScalar(.78 + riverNoise(index, 71) * .49) };
    if (forks && canyon && index % 3 === 0) {
      rocks.push({ ...placement, size: size * 1.36, color: new THREE.Color(palette.rock).multiplyScalar(.79 + riverNoise(index, 53) * .4) });
    } else {
      trees.push(placement);
    }
  }
  for (const rapid of race.features.filter(feature => feature.kind === "rapid")) {
    for (const side of [-1, 1]) for (let rockIndex = 0; rockIndex < 7; rockIndex += 1) {
      const progress = THREE.MathUtils.lerp(rapid.start, rapid.end, rockIndex / 7);
      const lip = course.at(progress, side * 1.17);
      rocks.push({ x: lip.x, y: lip.y + .08, z: lip.z, size: 1.05 + riverNoise(rockIndex, 49 + side) * .62, turn: rockIndex * 2.68,
        color: new THREE.Color(palette.rock).multiplyScalar(.77 + riverNoise(rockIndex, 52) * .46) });
    }
  }
  scatterMeshes(scene, new THREE.DodecahedronGeometry(1, 0), rocks, [1, .49, .76], true);
  const crowns = leafyCrown();
  const broadleaf = trees.filter((_, index) => index % (canyon ? 4 : 3) !== 0);
  const pine = trees.filter((_, index) => index % (canyon ? 4 : 3) === 0);
  scatterMeshes(scene, crowns, bushes, [1.19, .66, .84], true);
  scatterMeshes(scene, new THREE.CylinderGeometry(.07, .115, .8, 7), trees.map(tree => ({
    ...tree, y: tree.y + tree.size * .39, color: new THREE.Color(0x68563c),
  })), [1, 1, 1]);
  const pineTier = createConiferTier();
  for (const tier of [0, 1, 2]) scatterMeshes(scene, pineTier, pine.map(tree => ({
    ...tree, y: tree.y + tree.size * (.71 + .239 * tier), color: tree.color.clone().multiplyScalar(.86 + tier * .18),
  })), [.37 - .08 * tier, .52 - .04 * tier, .34 - .07 * tier], true);
  for (const lobe of [0, 1, 2]) scatterMeshes(scene, crowns, broadleaf.map(tree => ({
    ...tree, x: tree.x + Math.cos(tree.turn + lobe * 2.1) * tree.size * .25,
    z: tree.z + Math.sin(tree.turn + lobe * 2.1) * tree.size * .27,
    y: tree.y + tree.size * (.91 + lobe * .12),
    color: tree.color.clone().multiplyScalar(.82 + lobe * .15),
  })), [.42 - lobe * .06, .47 - lobe * .06, .38], true);
  scatterMeshes(scene, new THREE.CylinderGeometry(1, 1, .055, 7), pads, [1.1, .5, .78]);
  scatterMeshes(scene, new THREE.ConeGeometry(.12, 1.25, 4).rotateZ(.27), reeds, [.58, 1, .6]);

  const gateLabelScale = race.distanceMeters ? Math.max(1, course.length / 220) : 1;
  gate(scene, course.at(0), course.closed, gateLabelScale, course.closed);
  if (!course.closed) gate(scene, course.at(1), true, gateLabelScale);
  if (course.closed) {
    const floatGeometry = new THREE.SphereGeometry(.35, 12, 8);
    const stem = new THREE.CylinderGeometry(.05, .075, .76, 8);
    const beacon = new THREE.MeshStandardMaterial({ color: 0xe1ac61, roughness: .49, emissive: 0xc48730, emissiveIntensity: .22 });
    for (const [index, progress] of [.333, .666].entries()) {
      const arm = course.armAt(progress, .5);
      const checkpoint = course.at(progress, 0, arm);
      const banks = riverFrame(scene, checkpoint);
      for (const side of [-1, 1]) {
        const lane = side * checkpoint.width * .84;
        riverMesh(banks, floatGeometry, beacon, lane, .14, 0).scale.set(1, .64, 1);
        riverMesh(banks, stem, beacon, lane, .60, 0);
      }
      const sign = riverSign(`SECTOR ${index + 2}`, "#1d413c");
      sign.scale.multiplyScalar(.70);
      sign.position.set(0, 2.18, 0);
      banks.add(sign);
    }
  }
  const crossing = forks ? THREE.MathUtils.lerp(forks[0].end, forks[1].start, .48) : race.layout === "narrows" ? .593 : .704;
  boardwalk(scene, course, crossing);
  addLanding(scene, course, .101);
  const housePoint = course.at(forks ? crossing : race.layout === "backwater" ? .45 : .537, canyon ? 1.92 : -1.91);
  const wheel = millHouse(scene, housePoint, heightField(housePoint.x, housePoint.z).height, canyon);
  return { wheel };
}
