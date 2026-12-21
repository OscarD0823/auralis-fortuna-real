import * as THREE from "three";
import { createRaceRenderer } from "../../shared/rendering/createRaceRenderer";
import { createFeatherTexture, createWaterNormalTexture, outdoorReflection } from "../../shared/rendering/outdoorMaterials";
import { projectRaceBounds, raceOverviewFrame } from "../../shared/rendering/raceFraming";
import { broadcastShot, type RaceView } from "../../shared/racing/raceView";
import {
  duckHazardProgress, duckSwimmerPosition, duckSwimmerStatus, getDuckRiverFeatures, isDuckWaterway, usesTerrainRiver,
  type DuckHazard, type DuckRacePlan,
} from "./duckRaceEngine";
import type { DuckRiverCourse, RiverPoint } from "./duckRiverCourse";
import { addDuckLandscape, riverFrame, riverMaterial, riverMesh, riverNoise, riverPalettes, riverSign } from "./duckRiverScenery";
import { duckLook } from "./duckLooks";

const tau = Math.PI * 2;

const addWater = (scene: THREE.Scene, race: DuckRacePlan, course: DuckRiverCourse) => {
  const palette = riverPalettes[race.layout];
  const normal = createWaterNormalTexture();
  normal.repeat.set(1.5, course.closed ? Math.round(course.length / 9.7) : course.length / 9.7);
  const ripples = normal.clone();
  ripples.repeat.set(3.6, course.closed ? Math.round(course.length / 5.3) : course.length / 5.3);

  const waterFeatures = getDuckRiverFeatures(race).filter(isDuckWaterway);
  const positions: number[] = [];
  const colors: number[] = [];
  const uv: number[] = [];
  const indices: number[] = [];
  const channels = race.forks || race.circuit ? course.channels : [{ start: -.04, end: 1.028, arm: undefined }];
  const meetingLanes = new Map(race.forks?.flatMap(fork => fork.arms.map(arm => [arm.id, { center: arm.center, width: 1 / fork.arms.length }])));
  const deep = new THREE.Color(palette.water);
  const shallows = new THREE.Color(palette.shallows);
  const riverbed = new THREE.Color(palette.wet).lerp(shallows, .28);
  const rapidColor = new THREE.Color(0xbde2d9);
  const currentsColor = new THREE.Color(0x459d9a);
  const slackColor = new THREE.Color(0x294e68);
  const color = new THREE.Color();
  for (const { start, end, arm } of channels) {
    const rings = race.circuit ? course.samples.length - 1 : race.forks ? Math.max(20, Math.ceil((end - start) * 390)) : 290;
    const lanes = arm ? 10 : 18;
    const offset = positions.length / 3;
    const currents = waterFeatures.filter(feature => feature.arm === arm);
    const inlet = arm ? meetingLanes.get(arm) : undefined;
    for (let row = 0; row <= rings; row += 1) {
      const fraction = row / rings;
      const progress = THREE.MathUtils.lerp(start, end, fraction);
      const point = course.at(progress, 0, arm);
      const weather = currents.find(feature => progress >= feature.start && progress <= feature.end);
      const local = weather ? (progress - weather.start) / (weather.end - weather.start) : 0;
      const blend = Math.sin(Math.PI * local);
      const shoreBlend = inlet ? THREE.MathUtils.smoothstep(Math.sin(Math.PI * fraction) ** 2, .035, .40) : 1;
      for (let column = 0; column <= lanes; column += 1) {
        const lane = column / lanes * 2 - 1;
        const meetingLane = inlet ? inlet.center + lane * inlet.width : lane;
        const x = point.x + lane * point.nx * point.width;
        const z = point.z + lane * point.nz * point.width;
        positions.push(x, point.y, z);
        uv.push((1 + meetingLane) / 2, progress);
        const distance = Math.abs(THREE.MathUtils.lerp(meetingLane, lane, shoreBlend));
        const riverbedVariation = .5 + .5 * Math.sin(x * .75 + z * .31) * Math.cos(z * .59 - x * .47);
        color.copy(deep).multiplyScalar(.69 + riverbedVariation * .18)
          .lerp(shallows, THREE.MathUtils.smoothstep(distance, .47, .98) * (.55 + riverbedVariation * .24));
        color.lerp(riverbed, THREE.MathUtils.smoothstep(distance, .81, 1.04) * (.32 + riverbedVariation * .25));
        if (weather) {
          if (weather.kind === "rapid") color.lerp(rapidColor, blend * (.31 + Math.sin(row * 1.13 + column * .45) ** 2 * .34));
          else color.lerp(lane * weather.fastSide > 0 ? currentsColor : slackColor, blend * .65);
        }
        colors.push(color.r, color.g, color.b);
        if (row < rings && column < lanes) {
          const cell = offset + row * (lanes + 1) + column;
          const next = cell + lanes + 1;
          indices.push(cell, cell + 1, next, cell + 1, next + 1, next);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = riverMesh(scene, geometry, new THREE.MeshPhysicalMaterial({ vertexColors: true,
    normalMap: normal, normalScale: new THREE.Vector2(.40, .57), roughness: .38, ior: 1.333, specularIntensity: .52,
    clearcoat: .19, clearcoatRoughness: .34, clearcoatNormalMap: ripples,
    clearcoatNormalScale: new THREE.Vector2(.42, .34), envMapIntensity: .63, side: THREE.DoubleSide }));
  mesh.name = "Riverbed and currents";
  const abutment: number[] = [];
  for (let index = 1; index < course.waterSamples.length; index++) {
    const a = course.waterSamples[index - 1], b = course.waterSamples[index];
    if (a.ground === undefined || b.ground === undefined || Math.min(a.y - a.ground, b.y - b.ground) < .62) continue;
    for (const side of [-1, 1]) {
      const ax = a.x + a.nx * a.width * side, az = a.z + a.nz * a.width * side;
      const bx = b.x + b.nx * b.width * side, bz = b.z + b.nz * b.width * side;
      abutment.push(ax, a.y + .21, az, bx, b.y + .21, bz, ax, a.y - .63, az,
        ax, a.y - .63, az, bx, b.y + .21, bz, bx, b.y - .63, bz);
    }
  }
  if (abutment.length) {
    const structure = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(abutment, 3));
    structure.computeVertexNormals();
    riverMesh(scene, structure, new THREE.MeshStandardMaterial({ color: 0x777a71, roughness: .76, side: THREE.DoubleSide }));
  }

  const flecks = waterFeatures.flatMap((feature, featureIndex) => Array.from({
    length: THREE.MathUtils.clamp(Math.ceil((feature.end - feature.start) * course.length * 1.05), feature.kind === "rapid" ? 28 : 19, 75),
  }, (_, index) => ({
    feature, lane: (index % 5 === 0 ? -feature.fastSide : feature.fastSide) * (.13 + riverNoise(index, 24 + featureIndex) * .78),
    offset: riverNoise(index, 47 + featureIndex), length: .34 + riverNoise(index, 16 + featureIndex) * 1.45,
  })));
  const strokes = new Float32Array(flecks.length * 6);
  const foamGeometry = new THREE.BufferGeometry();
  const streaks = new THREE.BufferAttribute(strokes, 3).setUsage(THREE.DynamicDrawUsage);
  foamGeometry.setAttribute("position", streaks);
  const foam = new THREE.LineSegments(foamGeometry, new THREE.LineBasicMaterial({ color: 0xe6f3dd, transparent: true, opacity: .67, depthWrite: false }));
  foam.frustumCulled = false;
  scene.add(foam);

  const shore: number[] = [];
  for (const { start, end, arm } of channels) {
    const count = Math.max(4, Math.ceil((end - start) * course.length / 9));
    for (let index = 0; index < count; index++) {
      const progress = THREE.MathUtils.lerp(start, end, (index + riverNoise(index, 532) * .82) / count);
      const side = index % 2 ? -1 : 1;
      const half = (.35 + riverNoise(index, 267) * .87) / course.length;
      const from = course.at(Math.max(start, progress - half), side * .88, arm);
      const middle = course.at(progress, side * .955, arm);
      const to = course.at(Math.min(end, progress + half), side * .89, arm);
      shore.push(from.x, from.y + .046, from.z, middle.x, middle.y + .046, middle.z,
        middle.x, middle.y + .046, middle.z, to.x, to.y + .046, to.z);
    }
  }
  if (shore.length) {
    const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(shore, 3));
    scene.add(new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0xcde6ce, transparent: true, opacity: .46, depthWrite: false })));
  }

  const island = riverMaterial(0x687759);
  const boulder = new THREE.DodecahedronGeometry(1, 0);
  if (usesTerrainRiver(race.seed)) {
    for (const feature of waterFeatures) {
      if (feature.kind !== "current") continue;
      for (let piece = 0; piece < 5; piece += 1) {
        const progress = feature.start + (feature.end - feature.start) * (.65 + piece * .035);
        const point = course.at(progress, 0, feature.arm);
        const rock = riverMesh(scene, boulder, island, point.x, point.y + .013, point.z);
        rock.scale.set(.31 + Math.sin(piece * .72) * .16, .23 + Math.sin(piece * .74) * .31, .41);
        rock.rotation.y = piece * 2.4;
      }
    }
  }

  return (seconds: number) => {
    normal.offset.set(.043 * seconds, -.21 * seconds);
    ripples.offset.set(-.071 * seconds, -.36 * seconds);
    flecks.forEach(({ feature, lane, offset, length }, index) => {
      const speed = feature.kind === "rapid" ? 1.02 : lane * feature.fastSide > 0 ? .6 : .19;
      const local = THREE.MathUtils.euclideanModulo(offset + seconds * speed, 1);
      const progress = THREE.MathUtils.lerp(feature.start, feature.end, local);
      const first = course.at(progress, lane, feature.arm);
      const last = course.at(Math.min(feature.end, progress + length / course.length), lane + .027, feature.arm);
      streaks.setXYZ(index * 2, first.x, first.y + .055, first.z);
      streaks.setXYZ(index * 2 + 1, last.x, last.y + .055, last.z);
    });
    streaks.needsUpdate = true;
  };
};

const shape = (frame: THREE.Object3D, material: THREE.Material, position: readonly [number, number, number], size: readonly [number, number, number]) => {
  const mesh = riverMesh(frame, new THREE.SphereGeometry(1, 12, 9), material, ...position);
  mesh.scale.set(...size);
  return mesh;
};

const addThreat = (scene: THREE.Scene, course: DuckRiverCourse, hazard: DuckHazard) => {
  const progress = duckHazardProgress(hazard) + (hazard.kind === "crocodile" ? 1.5 / course.length : 0);
  const center = course.at(progress, hazard.lane, hazard.arm);
  const frame = riverFrame(scene, center);
  const span = center.width * hazard.reach;
  let jaw: THREE.Group | undefined;
  let whirl: THREE.Group | undefined;
  if (hazard.kind === "rock") {
    const granite = riverMesh(frame, new THREE.DodecahedronGeometry(1, 0), riverMaterial(0x8a8981), 0, .23, 0);
    granite.scale.set(span, .8, span * .73);
    granite.rotation.set(.28, 1.3, .38);
    const moss = riverMesh(frame, new THREE.DodecahedronGeometry(1, 0), riverMaterial(0x78855a), -.25, .56, .06);
    moss.scale.set(span * .61, .33, span * .46);
  } else if (hazard.kind === "log") {
    const bark = riverMaterial(0x6d472e);
    const cap = riverMaterial(0xc9955a);
    const stump = riverMesh(frame, new THREE.CylinderGeometry(.36, .45, span * 2, 10), bark, 0, .13, 0);
    stump.rotation.z = Math.PI / 2;
    for (const side of [-1, 1]) {
      riverMesh(frame, new THREE.CylinderGeometry(.33, .33, .05, 14), cap, side * span, .13, 0).rotation.z = Math.PI / 2;
      riverMesh(frame, new THREE.TorusGeometry(.2, .016, 5, 12), bark, side * (span + .029), .13, 0).rotation.y = Math.PI / 2;
    }
    riverMesh(frame, new THREE.CylinderGeometry(.09, .18, .8, 7), bark, span * -.26, .41, .27).rotation.x = Math.PI / 3.5;
  } else if (hazard.kind === "eddy") {
    whirl = new THREE.Group();
    frame.add(whirl);
    const dark = riverMesh(whirl, new THREE.CircleGeometry(span * .95, 24), new THREE.MeshBasicMaterial({ color: 0x1b5266, transparent: true, opacity: .42, depthWrite: false }));
    dark.rotation.x = -Math.PI / 2;
    dark.position.y = .04;
    for (let strand = 0; strand < 3; strand += 1) {
      const dots = Array.from({ length: 43 }, (_, index) => {
        const angle = index * .17 + strand * tau / 3;
        const radius = span * (.16 + index / 52);
        return new THREE.Vector3(Math.cos(angle) * radius, .075, Math.sin(angle) * radius);
      });
      whirl.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(dots), new THREE.LineBasicMaterial({ color: 0xbee6e6, transparent: true, opacity: .72 })));
    }
  } else if (hazard.kind === "turtle") {
    const shell = riverMaterial(0x81724b);
    const skin = riverMaterial(0x637951);
    shape(frame, skin, [0, .15, .15], [span * .82, .27, .91]);
    shape(frame, shell, [0, .43, -.02], [span * .77, .44, .83]);
    shape(frame, skin, [0, .29, 1.01], [.27, .24, .42]);
    for (const side of [-1, 1]) for (const front of [-1, 1]) {
      shape(frame, skin, [side * span * .82, .045, front * .56], [.31, .12, .39]).rotation.y = side * front * .65;
    }
    for (let tile = 0; tile < 6; tile += 1) {
      const angle = tile * tau / 6;
      shape(frame, riverMaterial(0xa69661), [Math.cos(angle) * span * .42, .78, Math.sin(angle) * .37], [.24, .055, .2]);
    }
  } else {
    const skin = riverMaterial(0x526446);
    const scales = riverMaterial(0x697b4c);
    const snout = riverMaterial(0x879363);
    const mouth = riverMaterial(0x434532);
    const ivory = riverMaterial(0xf5e0ac);
    const eye = riverMaterial(0xd6b955);
    shape(frame, skin, [0, .19, -.58], [.66, .42, 1.51]);
    shape(frame, scales, [0, .39, -.65], [.54, .31, 1.22]);
    for (let vertebra = 0; vertebra < 6; vertebra += 1) {
      const tail = .39 - vertebra * .046;
      shape(frame, skin, [Math.sin(vertebra * .47) * vertebra * .087, .035, -1.62 - vertebra * .33], [tail * .88, tail * .5, .52]);
    }
    for (const side of [-1, 1]) for (let row = 0; row < 4; row += 1) {
      riverMesh(frame, new THREE.ConeGeometry(.125, .24, 4), scales, side * .18, .62, -.24 - row * .37);
    }
    shape(frame, scales, [0, .33, .57], [.43, .29, .58]);
    shape(frame, mouth, [0, .25, 1.28], [.36, .10, .64]);
    jaw = new THREE.Group();
    jaw.position.set(0, .34, .69);
    frame.add(jaw);
    shape(jaw, snout, [0, .12, .58], [.36, .125, .61]);
    for (const side of [-1, 1]) {
      shape(frame, eye, [side * .34, .57, .64], [.115, .095, .115]);
      for (let tooth = 0; tooth < 3; tooth += 1) riverMesh(jaw, new THREE.ConeGeometry(.054, .16, 4), ivory, side * .26, .037, .36 + tooth * .19).rotation.z = Math.PI;
    }
    frame.rotation.y += Math.PI;
  }
  return { hazard, progress, frame, jaw, whirl };
};

type DuckLook = ReturnType<typeof duckLook>;
interface DuckPart {
  position: [number, number, number];
  size: [number, number, number];
  tone?: "body" | "wing" | "feather" | "tail" | "breast" | "head" | "bill" | "billLower" | "trim";
  color?: number;
  only?: DuckLook["id"];
  feathered?: boolean;
  collar?: boolean;
  injured?: boolean;
  pitch?: number;
}

const duckParts: DuckPart[] = [
  { position: [0, .275, -.18], size: [.42, .34, .72], tone: "body", feathered: true },
  { position: [0, .29, -.71], size: [.225, .128, .36], tone: "tail", feathered: true, pitch: .28 },
  { position: [0, .505, .19], size: [.245, .285, .243], tone: "breast", feathered: true },
  { position: [0, .583, .24], size: [.248, .045, .244], tone: "trim", only: "mallard" },
  { position: [0, .618, .244], size: [.241, .035, .239], collar: true },
  { position: [0, .746, .37], size: [.234, .222, .266], tone: "head", feathered: true },
  { position: [0, .659, .644], size: [.153, .051, .213], tone: "bill" },
  { position: [0, .624, .648], size: [.143, .020, .202], tone: "billLower" },
  { position: [0, .92, .20], size: [.102, .12, .26], tone: "head", only: "tufted", pitch: -.53 },
  { position: [0, .66, -.26], size: [.235, .052, .14], color: 0xe9f0dc, injured: true },
];
for (const side of [-1, 1]) {
  duckParts.push(
    { position: [side * .27, .395, -.25], size: [.179, .192, .51], tone: "wing", feathered: true },
    { position: [side * .397, .421, -.36], size: [.063, .081, .29], tone: "feather", feathered: true },
    { position: [side * .28, .604, -.48], size: [.102, .222, .215], tone: "feather", feathered: true, only: "mandarin", pitch: -.52 },
    { position: [side * .186, .81, .29], size: [.065, .082, .222], tone: "trim", only: "mandarin", pitch: -.38 },
    { position: [side * .203, .785, .475], size: [.049, .043, .054], color: 0x272822 },
    { position: [side * .229, .801, .494], size: [.016, .016, .015], color: 0xd4cbad },
  );
}

const addDuckField = (scene: THREE.Scene, course: DuckRiverCourse, race: DuckRacePlan) => {
  const model = new THREE.SphereGeometry(1, race.swimmers.length > 50 ? 10 : 16, race.swimmers.length > 50 ? 7 : 11);
  const feathers = createFeatherTexture();
  const fieldLooks = race.swimmers.map(swimmer => duckLook(swimmer.number));
  const detail = new THREE.Object3D();
  const lookColor = new THREE.Color();
  const instances = duckParts.filter(part => !part.only || fieldLooks.some(look => look.id === part.only)).map(part => {
    const surface = new THREE.MeshStandardMaterial({ color: part.color ?? 0xffffff, roughness: part.feathered ? .79 : .48 });
    if (part.feathered) { surface.bumpMap = feathers; surface.bumpScale = .031; }
    const mesh = new THREE.InstancedMesh(model, surface, race.swimmers.length);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    const local = fieldLooks.map((look, index) => {
      if (part.only && part.only !== look.id) return undefined;
      if (part.tone || part.collar) {
        mesh.setColorAt(index, lookColor.set(part.tone ? look[part.tone] : race.swimmers[index].participant.color));
      }
      const [x, y, z] = part.position;
      const [width, height, depth] = part.size;
      detail.position.set(x * look.bulk, .28 + (y - .28) * look.neck, z * look.length);
      detail.scale.set(width * look.bulk, height * look.neck, depth * look.length);
      detail.rotation.x = part.pitch ?? 0;
      detail.updateMatrix();
      return detail.matrix.clone();
    });
    scene.add(mesh);
    return { mesh, local, injured: part.injured };
  });
  const participantColor = new THREE.Color();
  const world = new THREE.Object3D();
  const hide = new THREE.Matrix4().makeScale(0, 0, 0);
  const matrix = new THREE.Matrix4();
  const wake = new THREE.BufferAttribute(new Float32Array(race.swimmers.length * 12), 3).setUsage(THREE.DynamicDrawUsage);
  const wakeGeometry = new THREE.BufferGeometry().setAttribute("position", wake);
  const foam = new THREE.LineSegments(wakeGeometry, new THREE.LineBasicMaterial({ color: 0xdceee0, transparent: true, opacity: .48, depthWrite: false }));
  foam.frustumCulled = false;
  scene.add(foam);
  const ring = riverMesh(scene, new THREE.RingGeometry(.93, 1.04, 30), new THREE.MeshBasicMaterial({ color: 0xffd693, side: THREE.DoubleSide, depthTest: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.renderOrder = 8;
  let tag: THREE.Sprite | undefined;
  let tagText = "";
  const base = (race.swimmers.length > 80 ? .72 : race.swimmers.length > 34 ? .94 : 1.32)
    * (race.circuit ? THREE.MathUtils.clamp(course.length / 236, .55, 1) : 1);
  const lanes = Math.min(18, race.swimmers.length, Math.max(6, Math.ceil(Math.sqrt(race.swimmers.length * 1.8))));
  const rows = Math.ceil(race.swimmers.length / Math.max(1, lanes));
  const stagingDepth = Math.min(base * 1.84, (course.length * (race.circuit ? .013 : .034) - .62) / Math.max(1, rows - 1));

  return (elapsed: number, highlightId: string, reducedMotion: boolean) => {
    let activeTag: { label: string; point: RiverPoint } | undefined;
    ring.visible = false;
    for (const [index, swimmer] of race.swimmers.entries()) {
      const { progress, lane, speed, arm, draft } = duckSwimmerPosition(swimmer, elapsed);
      const status = duckSwimmerStatus(swimmer, elapsed);
      const blend = THREE.MathUtils.smoothstep(elapsed, 0, 1040);
      const row = Math.floor(index / lanes);
      const stagingLane = ((index % lanes + (row % 2 === 0 ? .16 : .46)) / (lanes - .39) - .5) * 1.54;
      const park = status === "finished" ? .004 + (race.circuit ? .006 : .009) * Math.min(1, (elapsed - swimmer.endMs) / 850) : 0;
      const point = course.at(THREE.MathUtils.lerp(-(.62 + row * stagingDepth) / course.length, progress + park, blend),
        THREE.MathUtils.lerp(stagingLane, lane, blend), arm);
      const marked = swimmer.participant.id === highlightId;
      if (marked) {
        activeTag = { point, label: status === "out" ? `× ${swimmer.number}` : `#${swimmer.number}` };
        ring.visible = true;
        ring.position.set(point.x, point.y + .095, point.z);
        ring.scale.setScalar(Math.max(1.08, base * 1.1));
        ring.material.color.copy(participantColor.set(status === "out" ? 0xe1aa77 : 0xffd693));
      }
      const size = marked ? Math.max(base, 1.3) : base;
      const mistake = !reducedMotion && speed > 0 && swimmer.incidents.some(event => (event.kind === "badStroke" || event.kind === "missedLine")
        && elapsed >= event.at && elapsed - event.at < 650);
      const bob = speed > 0 && !reducedMotion ? Math.sin(elapsed * .009 + index * 1.9) * (mistake ? .12 : .062) : 0;
      world.position.set(point.x, point.y + .052 + bob, point.z);
      world.rotation.set(0, Math.atan2(point.tx, point.tz), reducedMotion ? 0 : bob * .68);
      world.scale.setScalar(size);
      world.updateMatrix();
      for (const { mesh, local, injured } of instances) {
        const pose = local[index];
        mesh.setMatrixAt(index, status === "out" || !pose || injured && status !== "injured" ? hide : matrix.multiplyMatrices(world.matrix, pose));
      }
      const trail = speed > 0 && status !== "out" ? .82 + speed * (status === "injured" ? 17 : 29) + (draft ?? 0) * .48 + Number(mistake) * .62 : 0;
      for (const side of [-1, 1]) {
        const rowIndex = index * 4 + Number(side === 1) * 2;
        const shift = (mistake ? .61 : .39) * side * size;
        wake.setXYZ(rowIndex, point.x - point.tx * trail * .33 + point.nx * shift * .86, point.y + .045, point.z - point.tz * trail * .33 + point.nz * shift * .86);
        wake.setXYZ(rowIndex + 1, point.x - point.tx * trail + point.nx * shift * 1.89, point.y + .045, point.z - point.tz * trail + point.nz * shift * 1.89);
      }
    }
    instances.forEach(({ mesh }) => { mesh.instanceMatrix.needsUpdate = true; });
    wake.needsUpdate = true;
    if (activeTag && activeTag.label !== tagText) {
      if (tag) {
        scene.remove(tag);
        tag.material.map?.dispose();
        tag.material.dispose();
      }
      tagText = activeTag.label;
      tag = riverSign(tagText, "#1a3235", "#ffe7a5");
      tag.scale.set(4.25, 1.25, 1);
      scene.add(tag);
    }
    if (tag) {
      tag.visible = Boolean(activeTag);
      if (activeTag) tag.position.set(activeTag.point.x, activeTag.point.y + 2.13, activeTag.point.z);
    }
    return activeTag?.point;
  };
};

export function createDuckRiverScene(canvas: HTMLCanvasElement, race: DuckRacePlan, course: DuckRiverCourse) {
  const renderer = createRaceRenderer(canvas, race.swimmers.length <= 96);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  const scene = new THREE.Scene();
  const palette = riverPalettes[race.layout];
  const expanded = Boolean(race.forks || race.circuit);
  const worldScale = race.distanceMeters ? Math.max(1, course.length / 220) : 1;
  scene.background = new THREE.Color(palette.backdrop);
  scene.fog = new THREE.Fog(palette.backdrop, expanded ? 174 * worldScale : 123, expanded ? 330 * worldScale : 222);
  scene.add(new THREE.HemisphereLight(0xd2e5f5, 0x746957, 1.27));
  const sun = new THREE.DirectionalLight(0xffedda, 2.72);
  sun.position.set(-35, 73, 23).multiplyScalar(worldScale);
  const reflection = outdoorReflection(renderer, sun.position);
  scene.environment = reflection.texture;
  scene.environmentIntensity = .56;
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = expanded ? -126 * worldScale : -65;
  sun.shadow.camera.right = expanded ? 126 * worldScale : 65;
  sun.shadow.camera.top = expanded ? 90 * worldScale : 51;
  sun.shadow.camera.bottom = expanded ? -90 * worldScale : -51;
  sun.shadow.normalBias = .09;
  scene.add(sun);
  renderer.shadowMap.enabled = race.swimmers.length <= 48;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const terrain = addDuckLandscape(scene, course, race);
  const water = addWater(scene, race, course);
  const hazards = getDuckRiverFeatures(race).filter((feature): feature is DuckHazard => !isDuckWaterway(feature)).map(feature => addThreat(scene, course, feature));
  for (const { frame } of hazards) frame.traverse(object => { if (object instanceof THREE.Mesh) object.castShadow = true; });
  const field = addDuckField(scene, course, race);
  const clashes = race.swimmers.flatMap(swimmer => swimmer.incidents.filter(incident => incident.kind === "caught" || incident.kind === "injured" || incident.kind === "turtle"));

  const camera = new THREE.OrthographicCamera(-64, 64, 42, -42, .1, expanded ? 390 * worldScale : 240);
  const television = new THREE.PerspectiveCamera(50, 1, .12, camera.far);
  const view = expanded ? new THREE.Vector3(-12, 130, 91).multiplyScalar(worldScale) : new THREE.Vector3(-20, 74, 65);
  const target = new THREE.Vector3(0, 1.65 + course.drop * .27, 1.7);
  const focusOffset = view.clone();
  view.add(target);
  camera.position.copy(view);
  camera.lookAt(target);
  const edges = course.waterSamples.flatMap(point => [-1, 1].map(side => {
    const edge = side * point.width * 1.21;
    return new THREE.Vector3(point.x + point.nx * edge, point.y + .7, point.z + point.nz * edge);
  }));
  const overviewCamera = camera.clone();
  const fitOverview = course.closed ? raceOverviewFrame(overviewCamera, target, edges, .08) : undefined;
  const framing = projectRaceBounds(camera, edges);
  const framingSize = framing.getSize(new THREE.Vector3());
  const frameCenter = framing.getCenter(new THREE.Vector3());
  camera.translateX(frameCenter.x);
  camera.translateY(frameCenter.y + (course.closed ? 0 : 1.9));
  const overviewPosition = camera.position.clone();
  const focusPosition = new THREE.Vector3();
  let wasClose = false;
  let lastElapsed = 0;
  let lastCut = -1;
  let lastFocus = "";
  let previousView: RaceView = "overview";

  return {
    resize(width: number, height: number) {
      const aspect = width / height;
      const halfHeight = course.closed ? Math.max(framingSize.y, framingSize.x / aspect) * .57
        : Math.max(framingSize.y / 2 + 8.1, (framingSize.x / 2 + 7.0) / aspect);
      camera.left = -halfHeight * aspect;
      camera.right = halfHeight * aspect;
      camera.top = halfHeight;
      camera.bottom = -halfHeight;
      camera.updateProjectionMatrix();
      fitOverview?.(aspect);
      television.aspect = aspect;
      television.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, race.swimmers.length > 72 ? 1.3 : 1.65));
      renderer.setSize(width, height, false);
    },
    render(elapsed: number, highlightId: string, reducedMotion: boolean, view: RaceView = "overview") {
      const time = reducedMotion ? 0 : elapsed / 1000;
      water(time);
      terrain.wheel.rotation.z = -time * .76;
      for (const { hazard, progress, frame, jaw, whirl } of hazards) {
        if (whirl) whirl.rotation.y = -time * 2.8;
        if (!jaw && hazard.kind !== "turtle") continue;
        const incident = reducedMotion ? undefined : clashes.find(event => event.featureId === hazard.id && elapsed >= event.at - 260 && elapsed < event.at + 600);
        const intensity = incident ? Math.max(0, 1 - Math.abs(elapsed - incident.at) / (elapsed < incident.at ? 260 : 600)) : 0;
        const offset = (jaw ? .008 - intensity * .0025 : .0014) * (race.distanceMeters ? 220 / course.length : 1);
        const animal = course.at(progress + offset, hazard.lane + ((incident?.lane ?? hazard.lane) - hazard.lane) * intensity, hazard.arm);
        frame.position.set(animal.x, animal.y + Math.sin(time * 2.1 + progress * 30) * .06, animal.z);
        if (jaw) jaw.rotation.x = -intensity * .58;
      }
      const focus = field(elapsed, highlightId, reducedMotion);
      const close = view === "follow";
      if (close && focus) {
        focusPosition.set(focus.x, focus.y + .75, focus.z).add(focusOffset);
        const blend = wasClose && !reducedMotion ? 1 - Math.exp(-Math.max(0, elapsed - lastElapsed) / 145) : 1;
        camera.position.lerp(focusPosition, elapsed === lastElapsed ? 1 : blend);
      } else {
        camera.position.copy(overviewPosition);
      }
      const zoom = close && focus ? 3.12 * worldScale : 1;
      if (camera.zoom !== zoom) {
        camera.zoom = zoom;
        camera.updateProjectionMatrix();
      }
      wasClose = Boolean(close && focus);
      lastElapsed = elapsed;
      let activeCamera: THREE.Camera = fitOverview && view === "overview" ? overviewCamera : camera;
      if (view === "broadcast" && focus) {
        const shot = broadcastShot(elapsed, reducedMotion);
        if (shot.cut !== lastCut || previousView !== view || lastFocus !== highlightId || elapsed < 100) {
          const reach = THREE.MathUtils.clamp(course.length * .080, 12, 29);
          television.position.set(focus.x + reach * (focus.tx * shot.span + focus.nx * shot.side), focus.y + reach * shot.height,
            focus.z + reach * (focus.tz * shot.span + focus.nz * shot.side));
          television.fov = 56 / Math.sqrt(shot.zoom);
          television.updateProjectionMatrix();
          lastCut = shot.cut;
        }
        television.lookAt(focus.x + focus.tx * 1.7, focus.y + .42, focus.z + focus.tz * 1.7);
        activeCamera = television;
      }
      previousView = view;
      lastFocus = highlightId;
      renderer.render(scene, activeCamera);
    },
    dispose() {
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      const textures = new Set<THREE.Texture>();
      scene.traverse(object => {
        if (object instanceof THREE.InstancedMesh) object.dispose();
        if (object instanceof THREE.Mesh || object instanceof THREE.Line) geometries.add(object.geometry);
        if (!(object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Sprite)) return;
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          materials.add(material);
          if ("map" in material && material.map instanceof THREE.Texture) textures.add(material.map);
          if ("bumpMap" in material && material.bumpMap instanceof THREE.Texture) textures.add(material.bumpMap);
          if ("normalMap" in material && material.normalMap instanceof THREE.Texture) textures.add(material.normalMap);
        }
      });
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(material => material.dispose());
      textures.forEach(texture => texture.dispose());
      reflection.dispose();
      sun.shadow.dispose();
      renderer.dispose();
    },
  };
}
