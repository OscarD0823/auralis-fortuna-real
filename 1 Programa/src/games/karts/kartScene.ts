import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createRaceRenderer } from "../../shared/rendering/createRaceRenderer";
import { createConiferTier, createSurfaceTexture, outdoorReflection, sceneryNoise } from "../../shared/rendering/outdoorMaterials";
import { raceOverviewFrame } from "../../shared/rendering/raceFraming";
import { broadcastShot, type RaceView } from "../../shared/racing/raceView";
import type { Participant } from "../../core/types";
import type { KartPose } from "./kartEngine";
import { kartStartingGrid, type KartTrack } from "./kartTrack";
import { addKartField, drawKartModel } from "./kartCarModels";
import { kartCarType, type KartCarType } from "./kartCarTypes";

interface TrackMarks { pickupMask: number; traps: readonly { distance: number; lane: number }[] }
const tau = Math.PI * 2;
const yAxis = new THREE.Vector3(0, 1, 0);
const material = (color: number, roughness = .79, metalness = .06) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const box = (width: number, height: number, length: number) => new THREE.BoxGeometry(width, height, length);

function mesh<T extends THREE.Material>(parent: THREE.Object3D, geometry: THREE.BufferGeometry, surface: T, x = 0, y = 0, z = 0) {
  const object = new THREE.Mesh(geometry, surface);
  object.position.set(x, y, z);
  object.receiveShadow = true;
  parent.add(object);
  return object;
}

function frame(parent: THREE.Object3D, track: KartTrack, distance: number, lane = 0) {
  const pose = track.at(distance, lane);
  const group = new THREE.Group();
  group.position.set(pose.x, pose.y, pose.z);
  group.rotation.y = Math.atan2(pose.tx, pose.tz);
  parent.add(group);
  return group;
}

function ribbon(track: KartTrack, left: number, right: number, height: number, start = 0, end = track.length) {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const steps = Math.max(2, Math.ceil(track.samples.length * (end - start) / track.length));
  for (let index = 0; index <= steps; index++) {
    const distance = THREE.MathUtils.lerp(start, end, index / steps);
    const local = track.at(distance);
    for (const lane of [left, right]) {
      const offset = lane * local.width / track.halfWidth;
      const x = local.x + local.nx * offset, z = local.z + local.nz * offset;
      positions.push(x, local.y + height, z);
      uvs.push(x / 4, z / 4);
    }
    if (index < steps) {
      const first = index * 2;
      indices.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

type RoadMark = { left: number; right: number; start: number; end: number };

function kartRoadPaint(track: KartTrack, racers: number) {
  const curbs: [RoadMark[], RoadMark[]] = [[], []];
  const runoff: RoadMark[] = [];
  const width = track.halfWidth;
  if (track.expanded) for (let start = 0, index = 0; start < track.length; start += 2.6, index++) {
    const distance = start + 1.3;
    const turn = track.curvature(distance);
    if (Math.abs(turn) < .010) continue;
    const end = Math.min(track.length, start + 2.6);
    const inside = Math.sign(turn) * (width - .11);
    const outside = -Math.sign(turn) * (width + .75);
    curbs[index % 2].push({ left: inside - .42, right: inside + .42, start, end });
    if (track.at(distance).width > width * .63) {
      runoff.push({ left: outside - .61, right: outside + .61, start, end });
    }
  }
  const grid: RoadMark[] = [];
  const position = kartStartingGrid(track, racers);
  for (let index = 0; index < racers; index++) {
    const { distance, lane } = position(index);
    const localWidth = track.at(distance).width;
    const center = lane * width / localWidth;
    const half = Math.min(width * .195, .95 * width / localWidth);
    const front = distance + 1.03;
    grid.push({ left: center - half, right: center + half, start: front - .15, end: front });
    for (const side of [-1, 1]) {
      const corner = center + side * half;
      grid.push({ left: corner - .071, right: corner + .071, start: front - .63, end: front });
    }
  }
  return { curbs, runoff, grid };
}

function streetFacade() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 192;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = "#e8e1cc";
    context.fillRect(0, 0, 128, 192);
    for (let row = 0; row < 7; row++) {
      const floor = row * 26 + 6;
      context.fillStyle = "#bbb6a5";
      context.fillRect(0, floor + 17, 128, 3);
      for (let column = 0; column < 5; column++) {
        const windowX = 7 + 24 * column;
        context.fillStyle = "#777b75";
        context.fillRect(windowX, floor, 17, 17);
        context.fillStyle = sceneryNoise(column, row, 22) > .72 ? "#d8b98a" : "#5a707a";
        context.fillRect(windowX + 2, floor + 2, 13, 12);
        context.fillStyle = "#e1ded0";
        context.fillRect(windowX + 8, floor + 2, 1, 13);
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function addLandscape(scene: THREE.Scene, track: KartTrack) {
  const forest = track.terrain === "forest";
  const city = track.terrain === "city";
  const { left, right, top, bottom } = track.bounds;
  const centerX = (left + right) / 2, centerZ = (top + bottom) / 2;
  const probe = track.samples.filter((_, index) => index % 4 === 0);
  const groundAt = (x: number, z: number) => {
    let closest = probe[0];
    let squared = Infinity;
    for (const point of probe) {
      const distance = (point.x - x) ** 2 + (point.z - z) ** 2;
      if (distance < squared) { squared = distance; closest = point; }
    }
    const fromRoad = Math.sqrt(squared);
    const slope = THREE.MathUtils.smoothstep(fromRoad, closest.width + 3, 54);
    const hills = Math.sin(x * .045 + z * .018) * Math.cos(z * .057) * 3.8 + Math.sin(z * .082 - x * .023) * 2.8;
    const ridge = Math.max(0, Math.sin(x * .030 + 1.3) * Math.cos(z * .024)) ** 2 * (forest ? 28 : 17);
    const terrain = city ? 1 + (ridge + hills) * .34 : 1 + ridge + hills * (forest ? 1.1 : .84);
    return { distance: fromRoad, width: closest.width, height: THREE.MathUtils.lerp(closest.ground - .28, terrain, slope), slope };
  };
  const ground = new THREE.PlaneGeometry(Math.max(560, right - left + 245), Math.max(520, bottom - top + 245), 210, 194)
    .rotateX(-Math.PI / 2).translate(centerX, 0, centerZ);
  const position = ground.attributes.position;
  const uv = ground.attributes.uv;
  const shade = new THREE.Color();
  const dirt = new THREE.Color(forest ? 0x928270 : 0x967754);
  const field = new THREE.Color(city ? 0x9a9787 : forest ? 0x677747 : 0x83816a);
  const high = new THREE.Color(forest ? 0x5e6952 : 0x7d7162);
  const colors: number[] = [];
  for (let index = 0; index < position.count; index++) {
    const x = position.getX(index), z = position.getZ(index);
    const point = groundAt(x, z);
    position.setY(index, point.height);
    uv.setXY(index, x / 6, z / 6);
    shade.copy(dirt).lerp(field, THREE.MathUtils.smoothstep(point.distance, point.width + 2, point.width + 13))
      .lerp(high, point.slope * .6).multiplyScalar(.87 + sceneryNoise(x, z) * .24);
    colors.push(shade.r, shade.g, shade.b);
  }
  ground.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  ground.computeVertexNormals();
  const soil = createSurfaceTexture("soil");
  mesh(scene, ground, new THREE.MeshStandardMaterial({ vertexColors: true, map: soil, bumpMap: soil, bumpScale: .14, roughness: 1 }));
  const horizonSpan = Math.max(right - left, bottom - top, 520) * 5;
  const horizon = new THREE.PlaneGeometry(horizonSpan, horizonSpan).rotateX(-Math.PI / 2);
  const horizonUv = horizon.attributes.uv;
  for (let index = 0; index < horizon.attributes.position.count; index++) {
    horizonUv.setXY(index, (centerX + horizon.attributes.position.getX(index)) / 6, (centerZ + horizon.attributes.position.getZ(index)) / 6);
  }
  mesh(scene, horizon, new THREE.MeshStandardMaterial({ color: field.clone().lerp(high, .60), map: soil, roughness: 1 }), centerX, -8, centerZ);

  const pose = new THREE.Object3D();
  const trunks: { x: number; y: number; z: number; size: number; rot: number }[] = [];
  const boulders: typeof trunks = [];
  const buildings: typeof trunks = [];
  for (let index = 0; index < (forest ? 610 : 470); index++) {
    const x = centerX + (sceneryNoise(index, 1) - .5) * Math.max(370, right - left + 90);
    const z = centerZ + (sceneryNoise(index, 2) - .5) * Math.max(325, bottom - top + 90);
    const ground = groundAt(x, z);
    if (ground.distance < ground.width + 4.9) continue;
    const grove = Math.sin(x * .055 + z * .04) * Math.cos(z * .087 - x * .043);
    if (forest && sceneryNoise(index, 6) > .79 + grove * .28) continue;
    const size = 1.2 + sceneryNoise(index, 3) * (forest ? 6.2 : 4.2);
    const tree = forest ? index % 4 !== 0 : index % 3 === 0;
    const location = { x, y: ground.height, z, size, rot: sceneryNoise(index, 4) * tau };
    if (city && index % 2 === 0 && ground.distance > 14) buildings.push({ ...location, rot: Math.round(location.rot / (Math.PI / 2)) * (Math.PI / 2) });
    else (tree ? trunks : boulders).push(location);
  }
  const addScatter = (geometry: THREE.BufferGeometry, locations: typeof trunks, baseColor: number, height: number,
    sx: number, sy: number, sz: number, surface?: THREE.Material | THREE.Material[]) => {
    const instanced = new THREE.InstancedMesh(geometry, surface ?? material(0xffffff, .93), locations.length);
    locations.forEach(({ x, y, z, size, rot }, index) => {
      pose.position.set(x, y + size * height, z);
      pose.scale.set(size * sx, size * sy, size * sz);
      pose.rotation.set(0, rot, 0);
      pose.updateMatrix();
      instanced.setMatrixAt(index, pose.matrix);
      instanced.setColorAt(index, shade.setHex(baseColor).multiplyScalar(.76 + sceneryNoise(index, 5) * .42));
    });
    instanced.castShadow = true;
    instanced.receiveShadow = true;
    scene.add(instanced);
  };
  addScatter(new THREE.DodecahedronGeometry(1, 0), boulders, forest ? 0x79786e : 0x8e7964, .18, .84, .43, .66);
  if (buildings.length) {
    const walls = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9, map: streetFacade() });
    const concrete = material(0xb2aa97, .96);
    addScatter(box(1.55, 2.9, 1.8), buildings, 0xcfc3ae, 1.37, 1, 1, 1, [walls, walls, concrete, concrete, walls, walls]);
    addScatter(box(1.66, .14, 1.93), buildings, 0x84796e, 2.86, 1, 1, 1);
    addScatter(box(.54, .25, .63), buildings, 0xaeaa99, 3.01, 1, 1, 1);
  }
  addScatter(new THREE.CylinderGeometry(.055, .102, .95, 6), trunks, 0x685041, .35, 1, 1, 1);
  const crown = createConiferTier();
  for (const level of [0, 1, 2]) {
    addScatter(crown, trunks, forest ? 0x3d674a : 0x596b48,
      .79 + level * .30, .38 - level * .08, .68 - level * .13, .36 - level * .075);
  }
}

function addRoad(scene: THREE.Scene, track: KartTrack, racers: number) {
  const width = track.halfWidth;
  const gravel = createSurfaceTexture("gravel", 1.6);
  mesh(scene, ribbon(track, -width - 2.7, width + 2.7, -.10), new THREE.MeshStandardMaterial({ color: 0xac9a83, map: gravel, bumpMap: gravel, bumpScale: .16, roughness: 1 }));
  const asphalt = createSurfaceTexture("asphalt");
  mesh(scene, ribbon(track, -width, width, 0), new THREE.MeshStandardMaterial({ color: 0x666964, map: asphalt, bumpMap: asphalt, bumpScale: .055, roughness: .85 }));
  const edge = new THREE.MeshStandardMaterial({ color: 0xddd8c5, map: asphalt, bumpMap: asphalt, bumpScale: .035, roughness: .87 });
  for (const side of [-1, 1]) mesh(scene, ribbon(track, side * width - .12, side * width + .12, .021), edge);
  const rubber = new THREE.MeshStandardMaterial({ color: 0x2b302f, roughness: .94, transparent: true, opacity: .31, depthWrite: false });
  const streaks: THREE.BufferGeometry[] = [];
  for (let distance = 5; distance < track.length - 12; distance += 13) {
    const bend = track.curvature(distance + 5);
    if (Math.abs(bend) < .022) continue;
    const groove = Math.sign(bend) * (2.7 + sceneryNoise(distance, 41) * 1.9);
    for (const side of [-1, 1]) {
      const lane = groove + side * .78;
      const halfWidth = .10 + sceneryNoise(distance, side, 10) * .13;
      streaks.push(ribbon(track, lane - halfWidth, lane + halfWidth, .015, distance, distance + 7 + sceneryNoise(distance, side, 11) * 4));
    }
  }
  if (streaks.length) {
    const rubberGeometry = mergeGeometries(streaks);
    if (rubberGeometry) mesh(scene, rubberGeometry, rubber);
    streaks.forEach(geometry => geometry.dispose());
  } else rubber.dispose();
  const warm = material(0xbd573b);
  const cold = material(0xe2dbc5);
  const markings = kartRoadPaint(track, racers);
  const paint = (marks: RoadMark[], surface: THREE.Material, height: number) => {
    if (!marks.length) return;
    const pieces = marks.map(({ left, right, start, end }) => ribbon(track, left, right, height, start, end));
    const geometry = mergeGeometries(pieces);
    if (geometry) mesh(scene, geometry, surface);
    pieces.forEach(piece => piece.dispose());
  };
  paint(markings.grid, cold, .027);
  if (markings.runoff.length) paint(markings.runoff, new THREE.MeshStandardMaterial({
    color: track.terrain === "dry" ? 0xa57a4d : 0x638779, map: asphalt, roughness: .92,
  }), .012);
  const curb = box(.74, .09, 1.26);
  const barriers = material(0x889791, .69, .52);
  const barrier = box(.21, .23, 4.15);
  const post = box(.11, 1.04, .13);
  const posts: THREE.Matrix4[] = [], rails: THREE.Matrix4[] = [], warmCurbs: THREE.Matrix4[] = [], coldCurbs: THREE.Matrix4[] = [];
  const part = new THREE.Object3D();
  const placement = (distance: number, lane: number, height: number, forward = 0) => {
    const at = track.at(distance, lane);
    part.position.set(at.x + at.tx * forward, at.y + height, at.z + at.tz * forward);
    part.rotation.y = Math.atan2(at.tx, at.tz);
    part.updateMatrix();
    return part.matrix.clone();
  };
  for (let distance = 0; distance < track.length; distance += 4.1) {
    const turn = track.curvature(distance);
    const outer = turn > 0 ? -1 : 1;
    const localWidth = track.at(distance).width;
    for (const side of track.real ? [-1, 1] : [outer]) {
      const lane = side * (track.expanded ? localWidth * (1 + 1.65 / width) : localWidth + (track.real ? 1.9 : 2.8));
      posts.push(placement(distance, lane, .42));
      if (!track.expanded) rails.push(placement(distance, lane, .65));
    }
    if (track.expanded || Math.abs(turn) < .014) continue;
    const lane = -outer * (localWidth - .15);
    warmCurbs.push(placement(distance, lane, .045));
    coldCurbs.push(placement(distance, lane, .045, -1.29), placement(distance, lane, .045, 1.29));
  }
  const roadside = (geometry: THREE.BufferGeometry, surface: THREE.Material, transforms: THREE.Matrix4[], shadow = false) => {
    const instances = new THREE.InstancedMesh(geometry, surface, transforms.length);
    transforms.forEach((matrix, index) => instances.setMatrixAt(index, matrix));
    instances.receiveShadow = true;
    instances.castShadow = shadow;
    scene.add(instances);
  };
  roadside(post, barriers, posts, true);
  if (track.expanded) {
    barrier.dispose();
    curb.dispose();
    for (const side of [-1, 1]) {
      const rail = new THREE.CatmullRomCurve3(track.samples.map(point => {
        const lane = side * point.width * (1 + 1.65 / width);
        return new THREE.Vector3(point.x + point.nx * lane, point.y + .66, point.z + point.nz * lane);
      }), true);
      rail.arcLengthDivisions = track.samples.length * 2;
      mesh(scene, new THREE.TubeGeometry(rail, track.samples.length, .115, 5, true), barriers);
    }
    paint(markings.curbs[0], warm, .043);
    paint(markings.curbs[1], cold, .043);
  } else {
    roadside(barrier, barriers, rails);
    roadside(curb, warm, warmCurbs);
    roadside(curb, cold, coldCurbs);
  }
  const start = frame(scene, track, 0);
  const startWidth = track.at(0).width;
  const line = box(startWidth * 2 / 14, .055, .43);
  const black = material(0x1d2526);
  for (let column = 0; column < 14; column++) for (let row = 0; row < 2; row++) {
    mesh(start, line, (column + row) % 2 ? black : cold, (column - 6.5) * startWidth * 2 / 14, .031, (row - .5) * .43);
  }
  const steel = material(0x48545b, .64, .38);
  const grey = material(0x9e9f93);
  for (const side of [-1, 1]) {
    const border = side * (startWidth + 1.54);
    mesh(start, box(.36, 4.5, .48), steel, border, 2.08).castShadow = true;
    mesh(start, box(1.5, .3, 1.6), grey, border, .13).castShadow = true;
  }
  mesh(start, box(startWidth * 2 + 3.5, .65, .48), steel, 0, 4.2).castShadow = true;
  const canvas = document.createElement("canvas");
  canvas.width = 512; canvas.height = 86;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = "#22323a"; context.fillRect(0, 0, 512, 86);
    context.fillStyle = "#d78745"; context.fillRect(0, 77, 512, 9);
    context.fillStyle = "#f4e9cf"; context.font = "800 41px system-ui";
    context.textAlign = "center"; context.textBaseline = "middle";
    context.fillText(track.name.toLocaleUpperCase("es"), 256, 40, 480);
  }
  const decal = new THREE.CanvasTexture(canvas);
  decal.colorSpace = THREE.SRGBColorSpace;
  const signMaterial = new THREE.MeshBasicMaterial({ map: decal, toneMapped: false });
  const sign = new THREE.PlaneGeometry(11, 1.4);
  mesh(start, sign, signMaterial, 0, 4.6, -.27).rotation.y = Math.PI;
  mesh(start, sign, signMaterial, 0, 4.6, .27);
  mesh(start, box(3.26, .44, .48), steel, 0, 5.47);
  const lamp = new THREE.SphereGeometry(.137, 14, 8);
  const lights = Array.from({ length: 5 }, (_, index) => {
    const surface = new THREE.MeshStandardMaterial({ color: 0x362521, emissive: 0x0 });
    for (const side of [-1, 1]) mesh(start, lamp, surface, (index - 2) * .56, 5.47, side * .23);
    return surface;
  });
  const paddock = frame(scene, track, 9, width + 9);
  const sand = material(0xb5a68e);
  mesh(paddock, box(8.4, .36, 23), sand, 0, -.06);
  for (let row = 0; row < 4; row++) {
    mesh(paddock, box(1.28, row * .46 + .4, 22.5), grey, -2.8 + row * 1.25, row * .23).castShadow = true;
    mesh(paddock, box(1.22, .12, 22.5), row % 2 ? cold : steel, -2.8 + row * 1.25, .57 + row * .46);
  }
  mesh(paddock, box(7.0, .22, 24), steel, .25, 4.35).castShadow = true;
  for (const z of [-10.6, 10.6]) mesh(paddock, box(.22, 4.2, .22), steel, 2.9, 2.07, z);
  return (countdown: number | undefined, running: boolean) => {
    for (const [index, light] of lights.entries()) {
      const color = running ? 0x64e278 : countdown !== undefined && index < 7 - countdown * 2 ? 0xf13a2b : 0;
      light.emissive.setHex(color);
      light.emissiveIntensity = color ? 2.3 : 0;
    }
  };
}

function addFeatures(scene: THREE.Scene, track: KartTrack) {
  const crate = new THREE.BoxGeometry(.96, .96, .96);
  const cage = new THREE.EdgesGeometry(crate);
  const metal = material(0xa3a7a1, .65, .32);
  const gold = new THREE.MeshBasicMaterial({ color: 0xeead55 });
  const cyan = new THREE.MeshStandardMaterial({ color: 0x80ccc6, emissive: 0x27857e, emissiveIntensity: .56, roughness: .51 });
  const cyanWire = new THREE.LineBasicMaterial({ color: 0xdcfff7 });
  const tire = new THREE.TorusGeometry(.42, .16, 7, 14).rotateX(Math.PI / 2);
  const tireRubber = material(0x26292a, .97);
  return track.features.map(feature => {
    const group = frame(scene, track, feature.distance, feature.lane);
    if (feature.kind === "box") {
      const cargo = mesh(group, crate, cyan, 0, 1.22, 0);
      cargo.add(new THREE.LineSegments(cage, cyanWire));
      return cargo;
    }
    if (feature.kind === "tires") {
      for (const row of [-.54, .54]) for (let tier = 0; tier < 3; tier++) {
        mesh(group, tire, tireRubber, 0, .16 + tier * .24, row).castShadow = true;
      }
      return null;
    }
    const ramp = feature.kind === "ramp";
    const surface = mesh(group, box(feature.width * 2, .16, ramp ? 3.05 : 2.8), metal, 0, ramp ? .27 : .08, -.4);
    if (ramp) surface.rotation.x = -.18;
    for (let marker = -1; marker <= 1; marker++) {
      for (const side of [-1, 1]) {
        mesh(surface, box(.70, .018, .24), gold, side * .3, .093, marker * .72).rotation.y = side * -.61;
      }
    }
    return null;
  });
}

function addSky(scene: THREE.Scene, haze: number) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(276, 36, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false,
    uniforms: { haze: { value: new THREE.Color(haze) }, zenith: { value: new THREE.Color(0x5d8eb7) } },
    vertexShader: `varying vec3 direction; void main() { direction = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 haze;
      uniform vec3 zenith;
      varying vec3 direction;
      float random(vec2 cell) {
        return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
      }
      float vapor(vec2 point) {
        vec2 cell = floor(point);
        vec2 weight = smoothstep(0.0, 1.0, fract(point));
        return mix(mix(random(cell), random(cell + vec2(1.0, 0.0)), weight.x),
          mix(random(cell + vec2(0.0, 1.0)), random(cell + vec2(1.0, 1.0)), weight.x), weight.y);
      }
      void main() {
        vec3 ray = normalize(direction);
        float height = max(0.0, ray.y);
        vec3 color = mix(haze, zenith, smoothstep(0.00, 0.44, height));
        vec2 cloudPlane = ray.xz * 2.15 / (height + .15);
        float moisture = vapor(cloudPlane) * .59 + vapor(cloudPlane * 2.25 + 15.5) * .27 + vapor(cloudPlane * 5.2) * .14;
        float clouds = smoothstep(.49, .73, moisture) * smoothstep(.035, .205, height);
        color = mix(color, mix(vec3(.54, .64, .70), vec3(.92, .93, .92), smoothstep(.51, .77, moisture)), clouds * .78);
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);
  return sky;
}

export function createKartScene(canvas: HTMLCanvasElement, track: KartTrack, roster: readonly Participant[], cars: readonly KartCarType[]) {
  const renderer = createRaceRenderer(canvas, roster.length < 80);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  const scene = new THREE.Scene();
  const forest = track.terrain === "forest";
  const air = forest ? 0xadbfbd : 0xb6c6ce;
  const bounds = track.bounds;
  const middleX = (bounds.left + bounds.right) / 2, middleZ = (bounds.top + bounds.bottom) / 2;
  const fieldSpan = Math.max(bounds.right - bounds.left, bounds.bottom - bounds.top);
  scene.background = new THREE.Color(air);
  const sky = addSky(scene, air);
  const landscapeFog = new THREE.Fog(air, 140, Math.max(330, fieldSpan * 1.6));
  scene.fog = landscapeFog;
  const sun = new THREE.DirectionalLight(forest ? 0xffe2ba : 0xffecd5, 2.95);
  sun.position.set(-85, 112, -49);
  const reflection = outdoorReflection(renderer, sun.position);
  scene.environment = reflection.texture;
  scene.environmentIntensity = .51;
  sun.castShadow = roster.length < 85;
  sun.shadow.mapSize.set(1024, 1024);
  const shadowSpan = Math.max(118, fieldSpan * .58);
  sun.position.add(new THREE.Vector3(middleX, fieldSpan * .21, middleZ));
  sun.target.position.set(middleX, 0, middleZ);
  scene.add(sun.target);
  Object.assign(sun.shadow.camera, { left: -shadowSpan, right: shadowSpan, top: shadowSpan, bottom: -shadowSpan, near: 20, far: shadowSpan * 3.2 });
  sun.shadow.normalBias = .12;
  scene.add(sun, new THREE.HemisphereLight(0xd4e8fb, 0x716552, 1.27));
  renderer.shadowMap.enabled = sun.castShadow;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  addLandscape(scene, track);
  const setLights = addRoad(scene, track, roster.length);
  const pickups = addFeatures(scene, track);
  const field = addKartField(scene, roster, cars);
  const trapObjects = Array.from({ length: 24 }, () => {
    const trap = mesh(scene, new THREE.CircleGeometry(1.39, 22).rotateX(-Math.PI / 2), material(0x374a45, .29));
    trap.scale.set(1.15, 1, .64);
    return trap;
  });

  const chase = new THREE.PerspectiveCamera(55, 16 / 9, .16, Math.max(420, fieldSpan * 1.7));
  const television = new THREE.PerspectiveCamera(43, 16 / 9, .16, chase.far);
  const overview = new THREE.OrthographicCamera(-120, 120, 78, -78, .1, Math.max(550, fieldSpan * 2.2));
  const cameraTarget = new THREE.Vector3();
  const cameraPosition = new THREE.Vector3();
  let aspect = 1;
  let wasChasing = false;
  let cut = -1;
  let lastView: RaceView = "overview";
  let lastFollowed = -1;
  overview.position.set(middleX, Math.max(154, fieldSpan * .76), middleZ + Math.max(92, fieldSpan * .35));
  const start = track.at(0);
  const fitOverview = raceOverviewFrame(overview, new THREE.Vector3(middleX, 2.3, middleZ), [
    new THREE.Vector3(start.x, start.y + 6.5, start.z),
    ...track.samples.flatMap(point => [-1, 1].map(side => {
      const edge = side * (point.width + 2.8);
      return new THREE.Vector3(point.x + point.nx * edge, point.y, point.z + point.nz * edge);
    })),
  ], .07);

  return {
    resize(width: number, height: number) {
      aspect = width / height;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, roster.length > 60 ? 1.26 : 1.55));
      renderer.setSize(width, height, false);
      chase.aspect = aspect;
      chase.updateProjectionMatrix();
      television.aspect = aspect;
      television.updateProjectionMatrix();
      fitOverview(aspect);
    },
    render(poses: readonly KartPose[], marks: TrackMarks, now: number, followed: number, view: RaceView, reduced: boolean, countdown?: number) {
      field(track, poses);
      setLights(countdown, now > 0 && now < 1350);
      pickups.forEach((object, index) => {
        if (!object) return;
        object.visible = (marks.pickupMask & (1 << index)) === 0;
        object.rotation.y = reduced ? .65 : now * .0016 + index * .61;
        object.position.y = 1.18 + (reduced ? 0 : Math.sin(now * .0032 + index) * .14);
      });
      trapObjects.forEach((object, index) => {
        const trap = marks.traps[index];
        object.visible = Boolean(trap);
        if (!trap) return;
        const point = track.at(trap.distance, trap.lane);
        object.position.set(point.x, point.y + .06, point.z);
      });
      const pose = poses[followed];
      const following = view === "follow" && Boolean(pose);
      if (following) {
        const car = track.at(pose.distance, pose.lane);
        const lead = track.at(pose.distance + 10, pose.lane * .42);
        cameraTarget.set(lead.x, lead.y + 1.18, lead.z);
        cameraPosition.set(car.x - car.tx * 10.3, car.y + 5.5 + pose.air * .24, car.z - car.tz * 10.3);
        chase.position.lerp(cameraPosition, !wasChasing || reduced ? 1 : .18);
        chase.up.copy(yAxis);
        chase.lookAt(cameraTarget);
      }
      wasChasing = following;
      let activeCamera: THREE.Camera = following ? chase : overview;
      if (view === "broadcast" && pose) {
        const shot = broadcastShot(now, reduced);
        const target = track.at(pose.distance + 3.5, pose.lane * .72);
        const freshShot = shot.cut !== cut || lastView !== view || followed !== lastFollowed;
        if (freshShot || television.position.distanceToSquared(cameraTarget) > 115 ** 2) {
          const reach = Math.max(26, Math.min(47, pose.speed * 1.7));
          const post = track.at(pose.distance + reach * shot.span, 0);
          television.position.set(post.x + post.nx * reach * shot.side, post.y + reach * shot.height, post.z + post.nz * reach * shot.side);
          television.fov = 57 / Math.sqrt(shot.zoom);
          television.updateProjectionMatrix();
          cut = shot.cut;
        }
        cameraTarget.set(target.x, target.y + 1, target.z);
        television.lookAt(cameraTarget);
        activeCamera = television;
      }
      lastView = view;
      lastFollowed = followed;
      landscapeFog.near = activeCamera === overview ? Math.max(238, fieldSpan) : 140;
      landscapeFog.far = activeCamera === overview ? Math.max(590, fieldSpan * 2.35) : Math.max(330, fieldSpan * 1.6);
      sky.position.copy(activeCamera.position);
      renderer.render(scene, activeCamera);
    },
    dispose() {
      const geometries = new Set<THREE.BufferGeometry>();
      const surfaces = new Set<THREE.Material>();
      const textures = new Set<THREE.Texture>();
      scene.traverse(object => {
        if (object instanceof THREE.InstancedMesh) object.dispose();
        if (!(object instanceof THREE.Mesh || object instanceof THREE.Line)) return;
        geometries.add(object.geometry);
        for (const surface of Array.isArray(object.material) ? object.material : [object.material]) {
          surfaces.add(surface);
          if (surface.map instanceof THREE.Texture) textures.add(surface.map);
          if (surface.bumpMap instanceof THREE.Texture) textures.add(surface.bumpMap);
        }
      });
      for (const geometry of geometries) geometry.dispose();
      for (const texture of textures) texture.dispose();
      for (const surface of surfaces) surface.dispose();
      reflection.dispose();
      sun.shadow.dispose();
      renderer.dispose();
    },
  };
}

function circuitPath(track: KartTrack) {
  const road = new Path2D();
  track.samples.forEach((point, index) => index === 0 ? road.moveTo(point.x, point.z) : road.lineTo(point.x, point.z));
  road.closePath();
  return road;
}

export function createKartMinimap(canvas: HTMLCanvasElement, track: KartTrack, roster: readonly Participant[]) {
  const context = canvas.getContext("2d");
  if (!context) return null;
  const road = circuitPath(track);
  const width = canvas.width, height = canvas.height;
  const x = track.samples.map(point => point.x), z = track.samples.map(point => point.z);
  const left = Math.min(...x), right = Math.max(...x), top = Math.min(...z), bottom = Math.max(...z);
  const scale = Math.min((width - 30) / (right - left), (height - 28) / (bottom - top));
  const start = track.at(0);
  return (poses: readonly KartPose[], focused: number) => {
    context.clearRect(0, 0, width, height);
    context.save();
    context.translate((width - (left + right) * scale) / 2, (height - (top + bottom) * scale) / 2);
    context.scale(scale, scale);
    context.lineJoin = "round";
    context.strokeStyle = "#819086";
    context.lineWidth = 8;
    context.stroke(road);
    context.strokeStyle = "#363e39";
    context.lineWidth = 5;
    context.stroke(road);
    context.strokeStyle = "#ffe5b8";
    context.lineWidth = 1.9;
    context.beginPath();
    context.moveTo(start.x - start.nx * 5, start.z - start.nz * 5);
    context.lineTo(start.x + start.nx * 5, start.z + start.nz * 5);
    context.stroke();
    poses.forEach((pose, index) => {
      if (index === focused) return;
      const point = track.at(pose.distance);
      context.fillStyle = roster[index].color;
      context.beginPath(); context.arc(point.x, point.z, 2.25, 0, tau); context.fill();
    });
    const leader = poses[focused];
    if (leader) {
      const point = track.at(leader.distance);
      context.fillStyle = "#fff6dd";
      context.beginPath(); context.arc(point.x, point.z, 4.1, 0, tau); context.fill();
      context.fillStyle = roster[focused].color;
      context.beginPath(); context.arc(point.x, point.z, 2.4, 0, tau); context.fill();
    }
    context.restore();
  };
}

export function createKartCanvas(canvas: HTMLCanvasElement, track: KartTrack, roster: readonly Participant[],
  cars: readonly KartCarType[] = roster.map((_, index) => kartCarType(index).id)) {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No hay un lienzo disponible para la carrera.");
  let width = 1;
  let height = 1;
  const { left, right, top, bottom } = track.bounds;
  const ratios = () => Math.min(width / (right - left + 28), height / (bottom - top + 28));
  const pavement = (shoulder: number) => {
    const outline = new Path2D();
    for (const [index, point] of track.samples.entries()) {
      const next = track.samples[(index + 1) % track.samples.length];
      const outer = point.width + shoulder * (track.expanded ? point.width / track.halfWidth : 1);
      const ahead = next.width + shoulder * (track.expanded ? next.width / track.halfWidth : 1);
      outline.moveTo(point.x - point.nx * outer, point.z - point.nz * outer);
      outline.lineTo(next.x - next.nx * ahead, next.z - next.nz * ahead);
      outline.lineTo(next.x + next.nx * ahead, next.z + next.nz * ahead);
      outline.lineTo(point.x + point.nx * outer, point.z + point.nz * outer);
      outline.closePath();
    }
    return outline;
  };
  const shoulder = pavement(2.5), asphalt = pavement(0);
  const roadPaint = (marks: RoadMark[]) => {
    const path = new Path2D();
    for (const { left, right, start, end } of marks) {
      const points = [start, (start + end) / 2, end].map(distance => track.at(distance));
      const edge = (point: typeof points[number], lane: number) => {
        const offset = lane * point.width / track.halfWidth;
        return [point.x + point.nx * offset, point.z + point.nz * offset] as const;
      };
      path.moveTo(...edge(points[0], left));
      points.slice(1).forEach(point => path.lineTo(...edge(point, left)));
      points.reverse().forEach(point => path.lineTo(...edge(point, right)));
      path.closePath();
    }
    return path;
  };
  const paint = kartRoadPaint(track, roster.length);
  const grid = roadPaint(paint.grid), inside = paint.curbs.map(roadPaint), outside = roadPaint(paint.runoff);
  const points = track.features.map(feature => track.at(feature.distance, feature.lane));
  return {
    resize(nextWidth: number, nextHeight: number) { width = canvas.width = nextWidth; height = canvas.height = nextHeight; },
    render(poses: readonly KartPose[], marks: TrackMarks, time: number, focused: number, view: RaceView, reduced: boolean, _countdown?: number) {
      const close = view !== "overview";
      const shot = view === "broadcast" ? broadcastShot(time, reduced) : undefined;
      const follow = close ? poses[focused] : undefined;
      const overviewScale = ratios();
      const closeScale = Math.max(overviewScale * 1.64, Math.min(width / 68, height / 45));
      const scale = follow ? closeScale * (shot ? shot.zoom / 1.45 : 1) : overviewScale;
      const focus = follow ? track.at(follow.distance + (shot ? shot.span * 8 : 0), follow.lane) : { x: (left + right) / 2, z: (top + bottom) / 2 };
      context.fillStyle = track.terrain === "forest" ? "#52654b" : "#8b785c";
      context.fillRect(0, 0, width, height);
      context.save();
      context.translate(width * .5 - focus.x * scale, height * .5 - focus.z * scale);
      context.scale(scale, scale);
      context.lineJoin = "round";
      context.fillStyle = "#b2a185";
      context.fill(shoulder);
      context.fillStyle = track.terrain === "dry" ? "#a27c50" : "#6d9684";
      context.fill(outside);
      context.fillStyle = "#3b4447";
      context.fill(asphalt);
      context.fillStyle = "#b9533b";
      context.fill(inside[0]);
      context.fillStyle = "#eee1c5";
      context.fill(inside[1]);
      context.fill(grid);
      track.features.forEach((feature, index) => {
        if (feature.kind === "box" && marks.pickupMask & (1 << index)) return;
        context.fillStyle = feature.kind === "box" ? "#8fe9df" : feature.kind === "tires" ? "#14232a" : "#fbbb68";
        context.fillRect(points[index].x - .58, points[index].z - .58, 1.16, 1.16);
      });
      const start = track.at(0);
      context.strokeStyle = "#fff3d7";
      context.lineWidth = .9;
      context.beginPath();
      context.moveTo(start.x - start.nx * start.width, start.z - start.nz * start.width);
      context.lineTo(start.x + start.nx * start.width, start.z + start.nz * start.width);
      context.stroke();
      for (const trap of marks.traps) {
        const point = track.at(trap.distance, trap.lane);
        context.fillStyle = "#233e3e";
        context.beginPath(); context.arc(point.x, point.z, 1.12, 0, tau); context.fill();
      }
      poses.forEach((pose, index) => {
        const point = track.at(pose.distance, pose.lane);
        context.save(); context.translate(point.x, point.z); context.rotate(Math.atan2(-point.tx, point.tz) - pose.yaw);
        if (index === focused) { context.strokeStyle = "#ffdfa1"; context.lineWidth = .38; context.strokeRect(-1.1, -1.55, 2.2, 3.1); }
        drawKartModel(context, cars[index], roster[index].color);
        context.restore();
      });
      context.restore();
    },
    dispose() {},
  };
}
