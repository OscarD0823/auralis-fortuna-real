import * as THREE from "three";
import { createRaceRenderer } from "../../shared/rendering/createRaceRenderer";
import {
  duckHazardProgress, duckSwimmerPosition, duckSwimmerStatus, getDuckRiverFeatures, isDuckWaterway, usesTerrainRiver,
  type DuckHazard, type DuckRacePlan,
} from "./duckRaceEngine";
import type { DuckRiverCourse, RiverPoint } from "./duckRiverCourse";
import { addDuckLandscape, riverFrame, riverMaterial, riverMesh, riverNoise, riverPalettes, riverSign } from "./duckRiverScenery";

const tau = Math.PI * 2;

const addWater = (scene: THREE.Scene, race: DuckRacePlan, course: DuckRiverCourse) => {
  const palette = riverPalettes[race.layout];
  const textureCanvas = document.createElement("canvas");
  textureCanvas.width = textureCanvas.height = 128;
  const context = textureCanvas.getContext("2d");
  if (context) {
    context.fillStyle = "#deded5";
    context.fillRect(0, 0, 128, 128);
    for (let wave = 0; wave < 150; wave += 1) {
      const x = riverNoise(wave, 11) * 128;
      const y = riverNoise(wave, 12) * 128;
      const width = 1 + riverNoise(wave, 13) * 14;
      context.strokeStyle = wave % 3 === 0 ? "#ffffff73" : "#7b9a9134";
      context.beginPath();
      context.moveTo(x, y);
      context.quadraticCurveTo(x + width / 2, y - 2.4, x + width, y + 1.8);
      context.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2.2, course.length / 8.8);
  texture.anisotropy = 4;

  const waterFeatures = getDuckRiverFeatures(race).filter(isDuckWaterway);
  const positions: number[] = [];
  const colors: number[] = [];
  const uv: number[] = [];
  const indices: number[] = [];
  const channels = race.forks ? course.channels : [{ start: -.04, end: 1.028, arm: undefined }];
  const meetingLanes = new Map(race.forks?.flatMap(fork => fork.arms.map(arm => [arm.id, { center: arm.center, width: 1 / fork.arms.length }])));
  const deep = new THREE.Color(palette.water);
  const shallows = new THREE.Color(palette.shallows);
  const rapidColor = new THREE.Color(0xc6e3d3);
  const currentsColor = new THREE.Color(0x77b7af);
  const slackColor = new THREE.Color(0x335f6f);
  const color = new THREE.Color();
  for (const { start, end, arm } of channels) {
    const rings = race.forks ? Math.max(20, Math.ceil((end - start) * 390)) : 290;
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
        positions.push(point.x + lane * point.nx * point.width, point.y, point.z + lane * point.nz * point.width);
        uv.push((1 + meetingLane) / 2, progress);
        const shoreTint = THREE.MathUtils.lerp(Math.abs(meetingLane) ** 2.6, Math.abs(lane) ** 2.6, shoreBlend);
        color.copy(deep).lerp(shallows, shoreTint * .83);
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
  const mesh = riverMesh(scene, geometry, new THREE.MeshStandardMaterial({ vertexColors: true, map: texture, roughnessMap: texture,
    roughness: .53, metalness: .04, side: THREE.DoubleSide }));
  mesh.name = "Riverbed and currents";

  const flecks = waterFeatures.flatMap((feature, featureIndex) => Array.from({ length: feature.kind === "rapid" ? 28 : 19 }, (_, index) => ({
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
    texture.offset.y = -seconds * .2;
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

const duckParts = [
  { position: [0, .29, -.16], size: [.42, .37, .73], color: 0xddd0ab },
  { position: [0, .26, -.69], size: [.28, .17, .32], color: 0xb49c71 },
  { position: [-.27, .39, -.20], size: [.18, .19, .48], color: 0xd6c9a8 },
  { position: [.27, .39, -.20], size: [.18, .19, .48], color: 0xd6c9a8 },
  { position: [0, .51, .1], size: [.265, .24, .33], color: 0xffffff, participant: true },
  { position: [0, .70, .37], size: [.25, .262, .28], color: 0xece2c5 },
  { position: [0, .61, .64], size: [.175, .08, .205], color: 0xc18b45 },
  { position: [-.205, .758, .45], size: [.053, .047, .057], color: 0x283536 },
  { position: [.205, .758, .45], size: [.053, .047, .057], color: 0x283536 },
  { position: [0, .66, -.26], size: [.235, .052, .14], color: 0xe9f0dc, injured: true },
] as const;

const addDuckField = (scene: THREE.Scene, course: DuckRiverCourse, race: DuckRacePlan) => {
  const model = new THREE.SphereGeometry(1, 11, 8);
  const instances = duckParts.map(part => {
    const mesh = new THREE.InstancedMesh(model, riverMaterial(part.color, .75), race.swimmers.length);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    if ("participant" in part) race.swimmers.forEach((swimmer, index) => mesh.setColorAt(index, new THREE.Color(swimmer.participant.color)));
    scene.add(mesh);
    return mesh;
  });
  const participantColor = new THREE.Color();
  const world = new THREE.Object3D();
  const detail = new THREE.Object3D();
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
  const lanes = Math.min(18, Math.max(3, Math.ceil(Math.sqrt(race.swimmers.length * 1.15))));
  const stagingDepth = Math.min(1.2, course.length * .028 / Math.ceil(race.swimmers.length / lanes));
  const base = race.swimmers.length > 80 ? .72 : race.swimmers.length > 34 ? .94 : 1.32;

  return (elapsed: number, highlightId: string, reducedMotion: boolean) => {
    let activeTag: { label: string; point: RiverPoint } | undefined;
    ring.visible = false;
    for (const [index, swimmer] of race.swimmers.entries()) {
      const { progress, lane, speed, arm } = duckSwimmerPosition(swimmer, elapsed);
      const status = duckSwimmerStatus(swimmer, elapsed);
      const blend = THREE.MathUtils.smoothstep(elapsed, 0, 1040);
      const stagingLane = ((index % lanes) / (lanes - 1) - .5) * 1.56;
      const row = Math.floor(index / lanes);
      const park = status === "finished" ? .005 + .009 * Math.min(1, (elapsed - swimmer.endMs) / 850) : 0;
      const point = course.at(THREE.MathUtils.lerp(-(.51 + row * stagingDepth) / course.length, progress + park, blend),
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
      const bob = speed > 0 && !reducedMotion ? Math.sin(elapsed * .009 + index * 1.9) * .062 : 0;
      world.position.set(point.x, point.y + .052 + bob, point.z);
      world.rotation.set(0, Math.atan2(point.tx, point.tz), reducedMotion ? 0 : bob * .68);
      world.scale.setScalar(size);
      world.updateMatrix();
      duckParts.forEach((part, partIndex) => {
        const mesh = instances[partIndex];
        if (status === "out" || ("injured" in part && status !== "injured")) {
          mesh.setMatrixAt(index, hide);
          return;
        }
        detail.position.set(part.position[0], part.position[1], part.position[2]);
        detail.scale.set(part.size[0], part.size[1], part.size[2]);
        detail.updateMatrix();
        mesh.setMatrixAt(index, matrix.multiplyMatrices(world.matrix, detail.matrix));
      });
      const trail = speed > 0 && status !== "out" ? .82 + speed * (status === "injured" ? 17 : 29) : 0;
      for (const side of [-1, 1]) {
        const rowIndex = index * 4 + Number(side === 1) * 2;
        const shift = .39 * side * size;
        wake.setXYZ(rowIndex, point.x - point.tx * trail * .4 + point.nx * shift, point.y + .045, point.z - point.tz * trail * .4 + point.nz * shift);
        wake.setXYZ(rowIndex + 1, point.x - point.tx * trail + point.nx * shift, point.y + .045, point.z - point.tz * trail + point.nz * shift);
      }
    }
    instances.forEach(mesh => { mesh.instanceMatrix.needsUpdate = true; });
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
  renderer.toneMappingExposure = 1.22;
  const scene = new THREE.Scene();
  const palette = riverPalettes[race.layout];
  const expanded = Boolean(race.forks);
  const worldScale = race.distanceMeters ? Math.max(1, course.length / 220) : 1;
  scene.background = new THREE.Color(palette.backdrop);
  scene.fog = new THREE.Fog(palette.backdrop, expanded ? 174 * worldScale : 123, expanded ? 330 * worldScale : 222);
  scene.add(new THREE.HemisphereLight(0xe2eddf, 0x756a53, 1.47));
  const sun = new THREE.DirectionalLight(0xffe6c9, 2.58);
  sun.position.set(-35, 73, 23).multiplyScalar(worldScale);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = expanded ? -126 * worldScale : -65;
  sun.shadow.camera.right = expanded ? 126 * worldScale : 65;
  sun.shadow.camera.top = expanded ? 90 * worldScale : 51;
  sun.shadow.camera.bottom = expanded ? -90 * worldScale : -51;
  sun.shadow.normalBias = .09;
  scene.add(sun);
  renderer.shadowMap.enabled = race.swimmers.length <= 48;
  renderer.shadowMap.type = THREE.BasicShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const terrain = addDuckLandscape(scene, course, race);
  const water = addWater(scene, race, course);
  const hazards = getDuckRiverFeatures(race).filter((feature): feature is DuckHazard => !isDuckWaterway(feature)).map(feature => addThreat(scene, course, feature));
  for (const { frame } of hazards) frame.traverse(object => { if (object instanceof THREE.Mesh) object.castShadow = true; });
  const field = addDuckField(scene, course, race);
  const clashes = race.swimmers.flatMap(swimmer => swimmer.incidents.filter(incident => incident.kind === "caught" || incident.kind === "injured" || incident.kind === "turtle"));

  const camera = new THREE.OrthographicCamera(-64, 64, 42, -42, .1, expanded ? 390 * worldScale : 240);
  const view = expanded ? new THREE.Vector3(-12, 130, 91).multiplyScalar(worldScale) : new THREE.Vector3(-20, 74, 65);
  const target = new THREE.Vector3(0, 1.65 + course.drop * .27, 1.7);
  const focusOffset = view.clone();
  view.add(target);
  camera.position.copy(view);
  camera.lookAt(target);
  const projected = new THREE.Vector3();
  const framing = new THREE.Box3();
  camera.updateMatrixWorld();
  for (const point of course.waterSamples) {
    for (const side of [-1, 1]) {
      const edge = side * point.width * 1.21;
      framing.expandByPoint(projected.set(point.x + point.nx * edge, point.y + .7, point.z + point.nz * edge).applyMatrix4(camera.matrixWorldInverse));
    }
  }
  const framingSize = framing.getSize(new THREE.Vector3());
  const frameCenter = framing.getCenter(new THREE.Vector3());
  camera.translateX(frameCenter.x);
  camera.translateY(frameCenter.y + 1.9);
  const overviewPosition = camera.position.clone();
  const focusPosition = new THREE.Vector3();
  let wasClose = false;
  let lastElapsed = 0;

  return {
    resize(width: number, height: number) {
      const aspect = width / height;
      const halfHeight = Math.max(framingSize.y / 2 + 8.1, (framingSize.x / 2 + 7.0) / aspect);
      camera.left = -halfHeight * aspect;
      camera.right = halfHeight * aspect;
      camera.top = halfHeight;
      camera.bottom = -halfHeight;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, race.swimmers.length > 72 ? 1.3 : 1.65));
      renderer.setSize(width, height, false);
    },
    render(elapsed: number, highlightId: string, reducedMotion: boolean, close = false) {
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
      if (close && focus) {
        focusPosition.set(focus.x, focus.y + .75, focus.z).add(focusOffset);
        const blend = wasClose && !reducedMotion ? 1 - Math.exp(-Math.max(0, elapsed - lastElapsed) / 145) : 1;
        camera.position.lerp(focusPosition, elapsed === lastElapsed ? 1 : blend);
      } else {
        camera.position.copy(overviewPosition);
      }
      const zoom = close && focus ? 2.05 * worldScale : 1;
      if (camera.zoom !== zoom) {
        camera.zoom = zoom;
        camera.updateProjectionMatrix();
      }
      wasClose = Boolean(close && focus);
      lastElapsed = elapsed;
      renderer.render(scene, camera);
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
        }
      });
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(material => material.dispose());
      textures.forEach(texture => texture.dispose());
      sun.shadow.dispose();
      renderer.dispose();
    },
  };
}
