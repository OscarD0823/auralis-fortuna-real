import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createRaceRenderer } from "../../shared/rendering/createRaceRenderer";
import { createContactShadowTexture, createSurfaceTexture, outdoorReflection } from "../../shared/rendering/outdoorMaterials";
import { raceOverviewFrame } from "../../shared/rendering/raceFraming";
import { taperCircuitEdges } from "../../shared/racing/circuitGeometry";
import { broadcastShot } from "../../shared/racing/raceView";
import {
  getMarbleMotion,
  getTrackPosition,
  marbleTrackWidthMeters,
  powerLabels,
  type MarbleTrackEvent,
  type MarbleTrack,
  type PreparedMarbleRace,
  type TrackObstacleType,
  type TrackSectionType,
  type TrackSurface,
  type TrackZone,
} from "./marbleRaceEngine";
import { createMarbleTrackPiece3D } from "./marbleTrackPieceKit";
import { cameraFarDistance, cameraPathCeiling, marbleCameraResponse, marbleChaseFraming, measureCameraPath, offsetCameraProgress, translateMarbleCamera } from "./marbleCameraPath";
import { marbleWeatherEnvelope } from "./marbleWeather";
import { constrainCameraSightline, createCameraCollisionCells, createCameraTrackCollider } from "./marbleCameraCollision";
import { trackFrameQuaternion } from "./marbleTrackFrame";
import { addMarbleFoundry, marbleYards } from "./marbleFoundry";
import { marbleFinish, marbleFinishes, type MarbleFinish } from "./marbleFinishes";

export type MarbleRaceVisualPhase = "ready" | "racing" | "finished";
export type MarbleFollowCameraStyle = "chase" | "onboard" | "trackside" | "aerial" | "broadcast";

interface TrackWorldPoint {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  normal: THREE.Vector3;
  up: THREE.Vector3;
  widthScale: number;
}

interface AnimatedPart {
  object: THREE.Object3D;
  update: (object: THREE.Object3D, elapsedSeconds: number) => void;
}

interface MarbleSceneState {
  key: string;
  raceIdentity: PreparedMarbleRace;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  followCamera: THREE.PerspectiveCamera;
  racerBodies: { mesh: THREE.InstancedMesh; slot: number }[];
  racerMeshes: THREE.InstancedMesh[];
  racerRings: THREE.InstancedMesh;
  racerShadows: THREE.InstancedMesh;
  racerLocators: THREE.Points;
  racerLabels: THREE.Sprite[];
  trackLabels: THREE.Sprite[];
  winnerLabel: THREE.Sprite | null;
  winnerCrowns: THREE.InstancedMesh;
  selectedRing: THREE.Mesh;
  followBeacon: THREE.Mesh;
  trackSamples: TrackWorldPoint[];
  cameraPathDistances: Float64Array;
  cameraCollider: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  cameraSolidObjects: THREE.Mesh[];
  cameraRaycaster: THREE.Raycaster;
  cameraHits: THREE.Intersection[];
  cameraSightOrigin: THREE.Vector3;
  cameraCandidate: THREE.Vector3;
  startPoint: TrackWorldPoint;
  motionPoint: TrackWorldPoint;
  lookAheadPoint: TrackWorldPoint;
  cameraAnchorPoint: TrackWorldPoint;
  matrix: THREE.Matrix4;
  quaternion: THREE.Quaternion;
  scaleVector: THREE.Vector3;
  positionVector: THREE.Vector3;
  stagingVector: THREE.Vector3;
  labelVector: THREE.Vector3;
  contentCenter: THREE.Vector3;
  followCameraTarget: THREE.Vector3;
  followAnchorPosition: THREE.Vector3;
  followFocus: THREE.Vector3;
  followCameraForward: THREE.Vector3;
  racerPositions: THREE.Vector3[];
  activeFollowRacerId: string | null;
  broadcastAnchor: number;
  contentWidth: number;
  contentDepth: number;
  projectedContentWidth: number;
  projectedContentHeight: number;
  fitOverview?: (aspect: number) => void;
  animatedParts: AnimatedPart[];
  weatherFeatures: { event: MarbleTrackEvent; group: THREE.Group }[];
  glowMaterials: THREE.MeshStandardMaterial[];
  participantCount: number;
  reducedMotion: boolean;
  shadowReady: boolean;
  resolutionScale: number;
  lastRenderAt: number;
  averageFrameMs: number;
  slowFrames: number;
  fastFrames: number;
  lastEffectsAt: number;
  lastMetricsAt: number;
  width: number;
  height: number;
}

const sceneStates = new WeakMap<HTMLCanvasElement, MarbleSceneState>();
const reflectionEnvironments = new WeakMap<THREE.WebGLRenderer, THREE.WebGLRenderTarget>();
const getReflectionEnvironment = (renderer: THREE.WebGLRenderer) => {
  let environment = reflectionEnvironments.get(renderer);
  if (!environment) {
    environment = outdoorReflection(renderer, new THREE.Vector3(-9, 21, 12));
    reflectionEnvironments.set(renderer, environment);
  }
  return environment.texture;
};
const disposeReflectionEnvironment = (renderer: THREE.WebGLRenderer) => {
  reflectionEnvironments.get(renderer)?.dispose();
  reflectionEnvironments.delete(renderer);
};
const WORLD_WIDTH = 28;
const WORLD_DEPTH = 21;
const GOLD = 0xd49a38;
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const FOLLOW_CAMERA_FOV: Record<MarbleFollowCameraStyle, number> = {
  chase: 60,
  onboard: 68,
  trackside: 58,
  aerial: 53,
  broadcast: 53,
};
const CAMERA_CLEARANCE_POSES = [
  { back: 1.8, side: 0, height: 3.2 },
  { back: 1.8, side: -1.8, height: 3.2 },
  { back: 1.8, side: 1.8, height: 3.2 },
  { back: 2.8, side: 0, height: 0.65 },
  { back: 1, side: -2.4, height: 0.65 },
  { back: 1, side: 2.4, height: 0.65 },
];

const hashText = (value: string) => {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

const trackWorldWidth = (track: MarbleTrack) => WORLD_WIDTH * track.mapScale;
const trackWorldDepth = (track: MarbleTrack) => WORLD_DEPTH * track.mapScale;

const trackElevation = (track: MarbleTrack, progress: number) => {
  const phase = (hashText(track.signature) % 628) / 100;
  const piece = getTrackPosition(track.points, progress);
  return 0.58 + piece.elevation + Math.sin(progress * Math.PI * (track.closed ? 8 : 7) + phase) * 0.018;
};

const worldPointAt = (track: MarbleTrack, progress: number): TrackWorldPoint => {
  const clamped = THREE.MathUtils.clamp(progress, 0, 1);
  const tangentWindow = track.closed ? Math.min(.002, 1.15 / track.lengthMeters) : .002;
  const beforeProgress = track.closed ? (clamped + 1 - tangentWindow) % 1 : Math.max(0, clamped - tangentWindow);
  const afterProgress = track.closed ? (clamped + tangentWindow) % 1 : Math.min(1, clamped + tangentWindow);
  const before = getTrackPosition(track.points, beforeProgress);
  const after = getTrackPosition(track.points, afterProgress);
  const source = getTrackPosition(track.points, clamped);
  const position = new THREE.Vector3(
    (source.x - 0.5) * trackWorldWidth(track),
    trackElevation(track, clamped),
    (source.y - 0.5) * trackWorldDepth(track),
  );
  const tangent = new THREE.Vector3(
    (after.x - before.x) * trackWorldWidth(track),
    trackElevation(track, afterProgress) - trackElevation(track, beforeProgress),
    (after.y - before.y) * trackWorldDepth(track),
  ).normalize();
  const flatTangent = new THREE.Vector3(tangent.x, 0, tangent.z).normalize();
  const normal = new THREE.Vector3(-flatTangent.z, 0, flatTangent.x)
    .applyAxisAngle(tangent, source.bank)
    .normalize();
  const up = normal.clone().cross(tangent).normalize();
  return { position, tangent, normal, up, widthScale: 1 };
};

const createEmptyWorldPoint = (): TrackWorldPoint => ({
  position: new THREE.Vector3(),
  tangent: new THREE.Vector3(0, 0, 1),
  normal: new THREE.Vector3(-1, 0, 0),
  up: new THREE.Vector3(0, 1, 0),
  widthScale: 1,
});

const sampleWorldPoint = (
  samples: readonly TrackWorldPoint[],
  progress: number,
  target: TrackWorldPoint,
) => {
  const position = THREE.MathUtils.clamp(progress, 0, 1) * (samples.length - 1);
  const startIndex = Math.floor(position);
  const endIndex = Math.min(samples.length - 1, startIndex + 1);
  const local = position - startIndex;
  target.position.lerpVectors(samples[startIndex].position, samples[endIndex].position, local);
  target.tangent.lerpVectors(samples[startIndex].tangent, samples[endIndex].tangent, local).normalize();
  target.normal.lerpVectors(samples[startIndex].normal, samples[endIndex].normal, local).normalize();
  target.up.lerpVectors(samples[startIndex].up, samples[endIndex].up, local).normalize();
  target.widthScale = THREE.MathUtils.lerp(samples[startIndex].widthScale, samples[endIndex].widthScale, local);
  return target;
};

const findOverheadTrackY = (
  samples: readonly TrackWorldPoint[],
  _racerProgress: number,
  referenceY: number,
  x: number,
  z: number,
  radius: number,
) => {
  return cameraPathCeiling(samples, referenceY, x, z, radius);
};

const metalMaterial = (color: THREE.ColorRepresentation, roughness = 0.55) => new THREE.MeshStandardMaterial({
  color,
  metalness: 0.56,
  roughness: Math.max(0.44, roughness),
});

const glowMaterial = (color: THREE.ColorRepresentation, intensity = 1.2) => new THREE.MeshStandardMaterial({
  color,
  emissive: color,
  emissiveIntensity: intensity * 0.48,
  metalness: 0.27,
  roughness: 0.52,
});

const glassMaterial = (color: THREE.ColorRepresentation) => new THREE.MeshPhysicalMaterial({
  color,
  emissive: color,
  emissiveIntensity: 0.08,
  metalness: 0.05,
  roughness: 0.34,
  transparent: true,
  opacity: 0.6,
});

const createMarbleLocatorTexture = () => {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (context) {
    context.beginPath();
    context.arc(32, 32, 21, 0, Math.PI * 2);
    context.lineWidth = 14;
    context.strokeStyle = "#101820";
    context.stroke();
    context.lineWidth = 7;
    context.strokeStyle = "#ffffff";
    context.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

const addMesh = <T extends THREE.BufferGeometry, M extends THREE.Material>(
  parent: THREE.Object3D,
  geometry: T,
  material: M,
  position: [number, number, number] = [0, 0, 0],
  rotation: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1],
) => {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  mesh.scale.set(...scale);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
};

const roundedRect = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) => {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
};

const createLabelSprite = (text: string, color: string, compact = false, depthTest = false) => {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) return new THREE.Sprite();
  context.clearRect(0, 0, canvas.width, canvas.height);
  roundedRect(context, 8, 14, 496, 100, 28);
  context.fillStyle = "rgba(2,10,14,.92)";
  context.fill();
  context.lineWidth = 6;
  context.strokeStyle = color;
  context.stroke();
  const gradient = context.createLinearGradient(0, 0, 512, 0);
  gradient.addColorStop(0, color);
  gradient.addColorStop(0.32, "#ffffff");
  gradient.addColorStop(1, color);
  context.fillStyle = gradient;
  context.font = `900 ${compact ? 38 : 42}px Montserrat, Arial`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text.toUpperCase(), 256, 65, 450);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest }));
  sprite.renderOrder = 20;
  sprite.scale.set(compact ? 2.35 : 3.15, compact ? 0.59 : 0.78, 1);
  return sprite;
};

const createTrackSamples = (track: MarbleTrack, participantCount: number) => {
  if (track.closed) {
    const count = Math.max(420, Math.ceil(track.lengthMeters / 1.28));
    const samples = Array.from({ length: count + 1 }, (_, index) => worldPointAt(track, index / count));
    const width = marbleTrackWidthMeters(track) / 2;
    const widths = taperCircuitEdges(samples.slice(0, -1).map(({ position, normal }) => ({
      x: position.x, y: position.y, z: position.z, nx: normal.x, nz: normal.z, width,
    })), 1.38, 2.4);
    samples.forEach((sample, index) => { sample.widthScale = widths[index % count] / width; });
    return samples;
  }
  const count = participantCount > 150
    ? Math.max(120, track.sections.length * 4)
    : participantCount > 96
      ? Math.max(150, track.sections.length * 5)
      : Math.max(180, track.sections.length * 7);
  return Array.from({ length: count }, (_, index) => worldPointAt(track, index / (count - 1)));
};

const createMarbleSurfaceTexture = (finish: MarbleFinish["id"]) => {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (context) {
    const pixels = context.createImageData(canvas.width, canvas.height);
    for (let y = 0; y < canvas.height; y += 1) {
      const latitude = y / (canvas.height - 1) * Math.PI;
      for (let x = 0; x < canvas.width; x += 1) {
        const longitude = x / canvas.width * Math.PI * 2;
        const envelope = Math.sin(latitude);
        const tilt = Math.acos(THREE.MathUtils.clamp(Math.cos(latitude) * .83 + envelope * Math.sin(longitude) * .558, -1, 1));
        const distortion = envelope * (Math.sin(longitude * 2 + latitude * 3) * .76 + Math.cos(longitude * 5 - latitude * 3) * .34);
        const strata = tilt * 13.6 + distortion;
        const grain = Math.max(0, Math.sin(longitude * 47 + latitude * 93) * Math.cos(longitude * 23 - latitude * 68)) ** 5;
        let shade: number;
        switch (finish) {
          case "swirl": {
            const sweep = tilt * 5.2 + distortion * 1.6;
            const ribbon = (.5 + .5 * Math.cos(sweep)) ** 3;
            shade = 155 + ribbon * 91 + Math.sin(sweep * 2.9) * 10;
            break;
          }
          case "agate": {
            const vein = (.5 + .5 * Math.cos(strata * 1.93 + 1.4)) ** 11;
            shade = 206 + Math.sin(strata) * 29 + vein * 32 - grain * 27 * envelope;
            break;
          }
          case "ceramic":
            shade = 239 - grain * 124 - (.5 + .5 * Math.sin(longitude * 79 - latitude * 65)) ** 24 * 16;
            break;
          case "steel":
            shade = 222 + Math.cos(strata * 2.3) * 7 + envelope * Math.sin(longitude * 18) * 5;
            break;
        }
        const index = (y * canvas.width + x) * 4;
        pixels.data[index] = shade;
        pixels.data[index + 1] = shade - (finish === "steel" ? 0 : 4);
        pixels.data[index + 2] = shade + (finish === "steel" ? 7 : -6);
        pixels.data[index + 3] = 255;
      }
    }
    context.putImageData(pixels, 0, 0);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
};

const createTrackArrowGeometry = () => {
  const shape = new THREE.Shape();
  shape.moveTo(-0.36, 0.02);
  shape.lineTo(-0.13, 0.02);
  shape.lineTo(-0.13, 0.5);
  shape.lineTo(0.13, 0.5);
  shape.lineTo(0.13, 0.02);
  shape.lineTo(0.36, 0.02);
  shape.lineTo(0, -0.52);
  shape.closePath();
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
};

const createRibbonGeometry = (
  samples: readonly TrackWorldPoint[],
  width: number,
  topOffset = 0,
  depth = 0.44,
) => {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  samples.forEach((sample, index) => {
    const halfWidth = width * sample.widthScale / 2;
    const left = sample.position.clone().addScaledVector(sample.normal, halfWidth).addScaledVector(sample.up, topOffset);
    const right = sample.position.clone().addScaledVector(sample.normal, -halfWidth).addScaledVector(sample.up, topOffset);
    const bottomLeft = left.clone().addScaledVector(sample.up, -depth);
    const bottomRight = right.clone().addScaledVector(sample.up, -depth);
    positions.push(
      left.x, left.y, left.z,
      right.x, right.y, right.z,
      bottomLeft.x, bottomLeft.y, bottomLeft.z,
      bottomRight.x, bottomRight.y, bottomRight.z,
    );
    const v = index / Math.max(1, samples.length - 1);
    uvs.push(0, v, 1, v, 0, v, 1, v);
    if (index === samples.length - 1) return;
    const base = index * 4;
    const next = base + 4;
    indices.push(
      base, next, base + 1, base + 1, next, next + 1,
      base + 2, base + 3, next + 2, base + 3, next + 3, next + 2,
      base, base + 2, next, base + 2, next + 2, next,
      base + 1, next + 1, base + 3, base + 3, next + 1, next + 3,
    );
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
};

const addTrackStructure = (trackGroup: THREE.Group, samples: readonly TrackWorldPoint[], width: number, steel: THREE.Material) => {
  const bays = samples.filter((_, index) => index % 17 === 5);
  const beams: THREE.Matrix4[] = [];
  const footings: THREE.Matrix4[] = [];
  const up = new THREE.Quaternion();
  const direction = new THREE.Vector3();
  const center = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const connect = (from: THREE.Vector3, to: THREE.Vector3, thickness: number) => {
    direction.subVectors(to, from);
    const length = direction.length();
    center.copy(from).lerp(to, .5);
    quaternion.setFromUnitVectors(Y_AXIS, direction.multiplyScalar(1 / length));
    scale.set(thickness, length, thickness);
    beams.push(new THREE.Matrix4().compose(center, quaternion, scale));
  };
  for (const bay of bays) {
    const across = new THREE.Vector3(bay.normal.x, 0, bay.normal.z).normalize();
    const along = new THREE.Vector3(bay.tangent.x, 0, bay.tangent.z).normalize();
    const bottom = -.89;
    const top = bay.position.y - .26;
    const height = top - bottom;
    const towerDepth = height > 3 ? .64 : .35;
    const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([side, end]) => bay.position.clone()
      .addScaledVector(across, side * width * .46).addScaledVector(along, end * towerDepth));
    // Tall piers belong beside any lower lane passing below this span.
    if (legs.some(leg => samples.some(sample => sample.position.y < top - .6
      && Math.hypot(leg.x - sample.position.x, leg.z - sample.position.z) < width * .54))) continue;
    for (const leg of legs) {
      const foot = new THREE.Vector3(leg.x, bottom, leg.z);
      const cap = new THREE.Vector3(leg.x, top, leg.z);
      connect(foot, cap, height > 4 ? .23 : .29);
      footings.push(new THREE.Matrix4().compose(foot.clone().setY(bottom + .16), up, new THREE.Vector3(.67, .38, .67)));
    }
    const crossbars = Math.min(5, Math.max(1, Math.ceil(height / 3.7)));
    for (let level = 0; level < crossbars; level += 1) {
      const floor = bottom + height * (level + .11) / crossbars;
      const ceiling = bottom + height * (level + .92) / crossbars;
      for (let face = 0; face < legs.length; face += 1) {
        const first = legs[face];
        const next = legs[(face + 1) % legs.length];
        connect(first.clone().setY(ceiling), next.clone().setY(ceiling), .17);
        if (height > 2) connect(first.clone().setY(floor), next.clone().setY(ceiling), .115);
      }
    }
  }
  const box = new THREE.BoxGeometry(1, 1, 1);
  const trusses = new THREE.InstancedMesh(box, steel, beams.length);
  trusses.name = "Riveted track trestles";
  beams.forEach((matrix, index) => trusses.setMatrixAt(index, matrix));
  trusses.castShadow = trusses.receiveShadow = true;
  trackGroup.add(trusses);
  const pads = new THREE.InstancedMesh(box, metalMaterial(0x937e65, .93), footings.length);
  footings.forEach((matrix, index) => pads.setMatrixAt(index, matrix));
  pads.receiveShadow = true;
  trackGroup.add(pads);
};

const addTrackBody = (
  scene: THREE.Scene,
  track: MarbleTrack,
  samples: readonly TrackWorldPoint[],
  lowDetail: boolean,
) => {
  const trackGroup = new THREE.Group();
  const width = marbleTrackWidthMeters(track);
  const yard = marbleYards[track.difficulty];
  scene.add(trackGroup);

  const deckMaterial = metalMaterial(yard.metal, 0.8);
  const deck = addMesh(trackGroup, createRibbonGeometry(samples, width + 0.58, 0, 0.64), deckMaterial);
  deck.castShadow = true;
  deck.receiveShadow = true;
  const deckTexture = createSurfaceTexture("steel");
  deckTexture.repeat.set(1.2, track.lengthMeters / (width * 2.2));
  const surfaceColors: Record<TrackSurface, THREE.Color> = {
    steel: new THREE.Color(0x979e9b),
    grip: new THREE.Color(0xb29b70),
    turbo: new THREE.Color(0x5f9b90),
    ice: new THREE.Color(0xa0c6d0),
    mesh: new THREE.Color(0x826b5e),
  };
  const laneMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: deckTexture,
    bumpMap: deckTexture,
    bumpScale: 0.046,
    metalness: 0.34,
    roughness: 0.65,
  });
  const laneGeometry = createRibbonGeometry(samples, width, 0.07, 0.1);
  const laneColors: number[] = [];
  let sectionIndex = 0;
  samples.forEach((_, index) => {
    const progress = index / (samples.length - 1);
    while (sectionIndex < track.sections.length - 1 && track.sections[sectionIndex].endProgress < progress) sectionIndex += 1;
    const { r, g, b } = surfaceColors[track.sections[sectionIndex].surface];
    const shade = sectionIndex % 2 ? .96 : 1.02;
    laneColors.push(r * shade, g * shade, b * shade, r * shade, g * shade, b * shade, r * .74, g * .74, b * .74, r * .74, g * .74, b * .74);
  });
  laneGeometry.setAttribute("color", new THREE.Float32BufferAttribute(laneColors, 3));
  const lane = addMesh(trackGroup, laneGeometry, laneMaterial);
  lane.receiveShadow = true;

  const guardrail = metalMaterial(0xb3afa0, 0.58);
  const lowerRail = metalMaterial(yard.trim, 0.74);
  const edgePaint = metalMaterial(0xd3c183, .88);
  [-1, 1].forEach((side) => {
    const outerRailPoints = samples.map((sample) => sample.position.clone()
      .addScaledVector(sample.normal, side * (width / 2 + 0.24) * sample.widthScale)
      .addScaledVector(sample.up, 0.37));
    const innerRailPoints = samples.map((sample) => sample.position.clone()
      .addScaledVector(sample.normal, side * (width / 2 + 0.06) * sample.widthScale)
      .addScaledVector(sample.up, 0.19));
    if (track.closed) { outerRailPoints.pop(); innerRailPoints.pop(); }
    const outerRailCurve = new THREE.CatmullRomCurve3(outerRailPoints, track.closed);
    const innerRailCurve = new THREE.CatmullRomCurve3(innerRailPoints, track.closed);
    if (track.closed) {
      outerRailCurve.arcLengthDivisions = innerRailCurve.arcLengthDivisions = samples.length * 2;
    }
    addMesh(trackGroup, new THREE.TubeGeometry(outerRailCurve, samples.length, 0.095, lowDetail ? 5 : 7, track.closed), guardrail);
    addMesh(trackGroup, new THREE.TubeGeometry(innerRailCurve, samples.length, 0.058, lowDetail ? 4 : 6, track.closed), lowerRail);
    const border = samples.map(sample => ({ ...sample, position: sample.position.clone()
      .addScaledVector(sample.normal, side * (width / 2 - .14) * sample.widthScale) }));
    addMesh(trackGroup, createRibbonGeometry(border, .075, .091, .013), edgePaint);
  });

  const seamSamples = samples.filter((_, index) => index > 3 && index < samples.length - 4 && index % 9 === 4);
  const seamGeometry = new THREE.BoxGeometry(width * 0.94, 0.032, 0.075);
  const seams = new THREE.InstancedMesh(seamGeometry, metalMaterial(0x070c0e, 0.48), seamSamples.length);
  seams.name = "SM_TrackModuleSeams";
  const signalSamples = samples.filter((_, index) => index > 9 && index < samples.length - 9 && index % 16 === 8);
  const signalPaint = new THREE.MeshStandardMaterial({ color: 0xd9d4bd, roughness: 0.9 });
  const signals = new THREE.InstancedMesh(createTrackArrowGeometry(), signalPaint, signalSamples.length);
  signals.name = "SM_TrackDirectionArrows";
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const signalScale = new THREE.Vector3(width * 0.54, 1, width * 0.54);
  seamSamples.forEach((sample, index) => {
    trackFrameQuaternion(sample.up, sample.tangent, quaternion);
    matrix.compose(
      sample.position.clone().addScaledVector(sample.up, 0.126),
      quaternion,
      new THREE.Vector3(sample.widthScale, 1, 1),
    );
    seams.setMatrixAt(index, matrix);
  });
  seams.receiveShadow = true;
  trackGroup.add(seams);
  signalSamples.forEach((sample, index) => {
    trackFrameQuaternion(sample.up, sample.tangent, quaternion);
    signalScale.x = width * .54 * sample.widthScale;
    matrix.compose(sample.position.clone().addScaledVector(sample.up, 0.119), quaternion, signalScale);
    signals.setMatrixAt(index, matrix);
  });
  signals.receiveShadow = true;
  trackGroup.add(signals);

  if (track.closed) {
    const turns = samples.flatMap((sample, index) => {
      if (index < 2 || index > samples.length - 3 || index % 3 !== 1) return [];
      const before = samples[index - 2], after = samples[index + 2];
      const bend = after.tangent.dot(sample.normal) - before.tangent.dot(sample.normal);
      return Math.abs(bend) >= .125 ? [{ sample, side: -Math.sign(bend), sharp: Math.abs(bend) > .32 }] : [];
    });
    if (turns.length) {
      const signs = new THREE.InstancedMesh(new THREE.BoxGeometry(.20, .075, 1.18),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .5, metalness: .19 }), turns.length);
      const amber = new THREE.Color(0xe3b655), rust = new THREE.Color(0xc37b51);
      const markerScale = new THREE.Vector3(1, 1, 1);
      turns.forEach(({ sample, side, sharp }, index) => {
        const point = sample.position.clone()
          .addScaledVector(sample.normal, side * (width / 2 + .18) * sample.widthScale)
          .addScaledVector(sample.up, .47);
        trackFrameQuaternion(sample.up, sample.tangent, quaternion);
        markerScale.x = Math.min(1, sample.widthScale + .22);
        matrix.compose(point, quaternion, markerScale);
        signs.setMatrixAt(index, matrix);
        signs.setColorAt(index, sharp ? rust : amber);
      });
      signs.name = "ClosedCircuitTurnReflectors";
      trackGroup.add(signs);
    }
  }

  const tieSamples = samples.filter((_, index) => index % 5 === 0);
  const tieGeometry = new THREE.BoxGeometry(width + 0.75, 0.27, 0.24);
  const ties = new THREE.InstancedMesh(tieGeometry, metalMaterial(0x585e5c, 0.78), tieSamples.length);
  tieSamples.forEach((sample, index) => {
    trackFrameQuaternion(sample.up, sample.tangent, quaternion);
    matrix.compose(sample.position.clone().addScaledVector(sample.up, -0.13), quaternion, new THREE.Vector3(sample.widthScale, 1, 1));
    ties.setMatrixAt(index, matrix);
  });
  ties.castShadow = false;
  ties.receiveShadow = true;
  trackGroup.add(ties);

  const boltGeometry = new THREE.CylinderGeometry(0.065, 0.065, 0.08, 7);
  const bolts = new THREE.InstancedMesh(boltGeometry, metalMaterial(0xa39a83, 0.56), tieSamples.length * 2);
  tieSamples.forEach((sample, index) => {
    [-1, 1].forEach((side, sideIndex) => {
      const position = sample.position.clone()
        .addScaledVector(sample.normal, side * (width / 2 + 0.18) * sample.widthScale)
        .addScaledVector(sample.up, 0.31);
      trackFrameQuaternion(sample.up, sample.tangent, quaternion);
      matrix.compose(position, quaternion, new THREE.Vector3(1, 1, 1));
      bolts.setMatrixAt(index * 2 + sideIndex, matrix);
    });
  });
  bolts.castShadow = false;
  trackGroup.add(bolts);

  const wallSamples = samples.filter((_, index) => index % 7 === 0);
  const wallGeometry = new THREE.BoxGeometry(0.34, 0.34, 0.42);
  const walls = new THREE.InstancedMesh(wallGeometry, metalMaterial(0x494d48, 0.68), wallSamples.length * 2);
  wallSamples.forEach((sample, index) => {
    trackFrameQuaternion(sample.up, sample.tangent, quaternion);
    [-1, 1].forEach((side, sideIndex) => {
      const position = sample.position.clone()
        .addScaledVector(sample.normal, side * (width / 2 + 0.17))
        .add(new THREE.Vector3(0, -0.04, 0));
      matrix.compose(position, quaternion, new THREE.Vector3(1, 1, 1));
      walls.setMatrixAt(index * 2 + sideIndex, matrix);
    });
  });
  walls.castShadow = false;
  walls.receiveShadow = true;
  trackGroup.add(walls);

  addTrackStructure(trackGroup, samples, width, metalMaterial(yard.metal, .77));
};

const orientGroupOnTrack = (group: THREE.Group, track: MarbleTrack, progress: number) => {
  const point = worldPointAt(track, progress);
  group.position.copy(point.position);
  trackFrameQuaternion(point.up, point.tangent, group.quaternion);
  return point;
};

const addPlatform = (group: THREE.Group, zone: TrackZone, trackWidth: number) => {
  const radius = trackWidth * (zone.type === "turbo" ? 0.86 : 0.92) * zone.scale;
  const base = addMesh(
    group,
    new THREE.CylinderGeometry(radius * 1.28, radius * 1.42, 0.52, 10),
    metalMaterial(0x303a3d, 0.2),
    [0, -0.28, 0],
  );
  if (zone.type === "turbo") base.scale.z = 1.65;
  addMesh(group, new THREE.TorusGeometry(radius, 0.075, 7, 32), glowMaterial(zone.color, 0.62), [0, 0.03, 0], [Math.PI / 2, 0, 0]);
  addMesh(group, new THREE.TorusGeometry(radius * 1.18, 0.06, 6, 10), metalMaterial(GOLD, 0.18), [0, -0.02, 0], [Math.PI / 2, 0, 0]);
  for (let index = 0; index < 8; index += 1) {
    const angle = (index / 8) * Math.PI * 2;
    addMesh(group, new THREE.CylinderGeometry(0.07, 0.07, 0.08, 6), metalMaterial(0xf0bc58, 0.15), [Math.cos(angle) * radius * 1.16, 0.03, Math.sin(angle) * radius * 1.16]);
  }
};

const addArrow = (group: THREE.Object3D, color: string, z: number, scale = 1) => {
  const arrow = addMesh(group, new THREE.ConeGeometry(0.22 * scale, 0.58 * scale, 3), glowMaterial(color, 1.6), [0, 0.18, z], [Math.PI / 2, 0, 0]);
  arrow.castShadow = false;
  return arrow;
};

const addIndustrialModule = (
  group: THREE.Group,
  zone: TrackZone,
  width: number,
  animatedParts: AnimatedPart[],
) => {
  const side = hashText(zone.id) % 2 === 0 ? 1 : -1;
  const module = new THREE.Group();
  module.position.set(side * width * 1.22, -0.1, ((hashText(`${zone.id}-offset`) % 100) / 100 - 0.5) * 0.9);
  group.add(module);
  const steel = metalMaterial(0x343d40, 0.2);
  const brass = metalMaterial(0xb97d24, 0.18);
  addMesh(module, new THREE.CylinderGeometry(0.78, 0.9, 0.35, 10), steel, [0, -0.12, 0]);
  addMesh(module, new THREE.TorusGeometry(0.72, 0.075, 7, 20), brass, [0, 0.08, 0], [Math.PI / 2, 0, 0]);

  if (["launch", "forge", "royal"].includes(zone.type)) {
    const cannon = new THREE.Group();
    cannon.position.y = 0.78;
    addMesh(cannon, new THREE.CylinderGeometry(0.2, 0.31, 1.55, 12), steel, [0, 0, 0], [Math.PI / 2, 0, 0]);
    [-0.47, 0.42].forEach((z) => addMesh(cannon, new THREE.TorusGeometry(0.285, 0.065, 7, 14), brass, [0, 0, z]));
    addMesh(cannon, new THREE.CylinderGeometry(0.12, 0.16, 0.8, 9), brass, [0, -0.5, 0]);
    cannon.rotation.y = side * 0.42;
    module.add(cannon);
    animatedParts.push({ object: cannon, update: (object, time) => { object.rotation.x = Math.sin(time * 0.42 + side) * 0.08; } });
  } else if (["turbine", "gravity"].includes(zone.type)) {
    const gear = new THREE.Group();
    gear.position.y = 0.28;
    addMesh(gear, new THREE.CylinderGeometry(0.58, 0.58, 0.22, 12), steel);
    addMesh(gear, new THREE.TorusGeometry(0.6, 0.12, 6, 12), brass, [0, 0, 0], [Math.PI / 2, 0, 0]);
    for (let tooth = 0; tooth < 12; tooth += 1) {
      const angle = tooth * Math.PI / 6;
      addMesh(gear, new THREE.BoxGeometry(0.18, 0.18, 0.32), brass, [Math.cos(angle) * 0.72, 0, Math.sin(angle) * 0.72], [0, -angle, 0]);
    }
    module.add(gear);
    animatedParts.push({ object: gear, update: (object, time) => { object.rotation.y = time * side * 0.45; } });
  } else {
    const tower = new THREE.Group();
    tower.position.y = 0.2;
    addMesh(tower, new THREE.CylinderGeometry(0.17, 0.28, 1.25, 8), steel, [0, 0.55, 0]);
    const energy = addMesh(tower, new THREE.SphereGeometry(0.28, 14, 10), glowMaterial(zone.color, 1.5), [0, 1.25, 0]);
    addMesh(tower, new THREE.TorusGeometry(0.44, 0.045, 6, 20), glowMaterial(zone.color, 1.15), [0, 1.25, 0], [Math.PI / 2, 0, 0]);
    module.add(tower);
    animatedParts.push({ object: energy, update: (object, time) => { object.scale.setScalar(1 + Math.sin(time * 2.1) * 0.12); } });
  }
  return side;
};

const addZoneFeature = (
  scene: THREE.Scene,
  track: MarbleTrack,
  zone: TrackZone,
  animatedParts: AnimatedPart[],
  glowMaterials: THREE.MeshStandardMaterial[],
  localLights: boolean,
  labelIndex: number,
) => {
  const group = new THREE.Group();
  orientGroupOnTrack(group, track, zone.centerProgress);
  scene.add(group);
  const width = marbleTrackWidthMeters(track);
  addPlatform(group, zone, width);
  const localFloorY = -group.position.y - 0.835;
  const floorGlow = addMesh(
    group,
    new THREE.CircleGeometry(width * 1.55 * zone.scale, 32),
    new THREE.MeshBasicMaterial({ color: zone.color, transparent: true, opacity: 0.075, depthWrite: false }),
    [0, localFloorY, 0],
    [-Math.PI / 2, 0, 0],
  );
  floorGlow.castShadow = false;
  floorGlow.receiveShadow = false;
  if (localLights) {
    const zoneLight = new THREE.PointLight(zone.color, 26 * zone.scale, 5.5 * zone.scale, 1.9);
    zoneLight.position.set(0, 1.7 * zone.scale, 0);
    group.add(zoneLight);
  }
  const accent = glowMaterial(zone.color, 1.25);
  glowMaterials.push(accent);
  const steel = metalMaterial(0x30383a, 0.2);
  const brass = metalMaterial(GOLD, 0.18);
  const scale = zone.scale;
  const factorySide = addIndustrialModule(group, zone, width, animatedParts);

  if (zone.type === "launch") {
    [-1, 1].forEach((side) => {
      addMesh(group, new THREE.CylinderGeometry(0.18, 0.22, 1.5, 10), steel, [side * width * 0.62, 0.72, 0]);
      addMesh(group, new THREE.TorusGeometry(0.23, 0.07, 6, 12), brass, [side * width * 0.62, 1.42, 0], [Math.PI / 2, 0, 0]);
    });
    addMesh(group, new THREE.BoxGeometry(width * 1.45, 0.22, 0.28), brass, [0, 1.52, 0]);
    const shutter = addMesh(group, new THREE.BoxGeometry(width * 1.05, 0.08, 0.12), accent, [0, 0.28, 0]);
    animatedParts.push({ object: shutter, update: (object, time) => { object.position.y = 0.3 + Math.sin(time * 2.2) * 0.12; } });
  } else if (zone.type === "turbo") {
    [-1.05, -0.35, 0.35, 1.05].forEach((z) => addArrow(group, zone.color, z, 1.1));
    [-1, 1].forEach((side) => addMesh(group, new THREE.BoxGeometry(0.12, 0.22, 3), brass, [side * width * 0.52, 0.14, 0]));
  } else if (zone.type === "turbine") {
    const fan = new THREE.Group();
    fan.position.y = 0.75;
    group.add(fan);
    addMesh(fan, new THREE.CylinderGeometry(0.3, 0.38, 0.46, 12), steel);
    for (let blade = 0; blade < 6; blade += 1) {
      const bladeGroup = new THREE.Group();
      bladeGroup.rotation.y = (blade / 6) * Math.PI * 2;
      addMesh(bladeGroup, new THREE.BoxGeometry(0.26, 0.12, 1.05), accent, [0, 0, 0.55], [0, -0.3, 0]);
      fan.add(bladeGroup);
    }
    animatedParts.push({ object: fan, update: (object, time) => { object.rotation.y = time * 1.85; } });
  } else if (zone.type === "ice") {
    const iceDeck = addMesh(
      group,
      new THREE.CylinderGeometry(width * 0.56 * scale, width * 0.62 * scale, 0.075, 14),
      glassMaterial("#8fe9ff"),
      [0, 0.13, 0],
    );
    iceDeck.castShadow = false;
    [-0.42, 0, 0.42].forEach((offset, index) => {
      const crack = addMesh(
        group,
        new THREE.BoxGeometry(0.025, 0.018, width * (index === 1 ? 0.78 : 0.54)),
        glowMaterial(index === 1 ? 0xc8f7ff : 0x58cce9, 0.72),
        [offset * scale, 0.185, 0],
        [0, (index - 1) * 0.48, 0],
      );
      crack.castShadow = false;
    });
    [[-0.72, 0.8, -0.25], [0, 1.35, 0.05], [0.7, 0.95, 0.3], [-0.35, 0.6, 0.55]].forEach(([x, height, z]) => {
      addMesh(group, new THREE.ConeGeometry(0.25 * scale, height * scale, 5), glassMaterial(zone.color), [x * scale, height * scale * 0.5, z * scale]);
    });
  } else if (zone.type === "portal") {
    const portal = new THREE.Group();
    portal.position.y = 1.15;
    group.add(portal);
    addMesh(portal, new THREE.TorusGeometry(0.9 * scale, 0.16, 9, 36), accent);
    addMesh(portal, new THREE.TorusGeometry(0.62 * scale, 0.045, 7, 28), glassMaterial(zone.color));
    [-1, 1].forEach((side) => addMesh(group, new THREE.BoxGeometry(0.28, 0.75, 0.42), steel, [side * 0.92 * scale, 0.2, 0]));
    animatedParts.push({ object: portal, update: (object, time) => { object.rotation.z = Math.sin(time * 0.8) * 0.12; object.scale.setScalar(1 + Math.sin(time * 2.4) * 0.04); } });
  } else if (zone.type === "forge") {
    [-1, 1].forEach((side) => addMesh(group, new THREE.BoxGeometry(0.3, 1.55, 0.42), steel, [side * width * 0.62, 0.65, 0]));
    addMesh(group, new THREE.BoxGeometry(width * 1.45, 0.28, 0.5), brass, [0, 1.48, 0]);
    const hammer = new THREE.Group();
    hammer.position.set(0, 1.35, 0);
    addMesh(hammer, new THREE.BoxGeometry(0.15, 1.25, 0.15), metalMaterial(0x815127, 0.5), [0, -0.55, 0]);
    addMesh(hammer, new THREE.BoxGeometry(1.05, 0.42, 0.52), steel, [0, -1.15, 0]);
    group.add(hammer);
    animatedParts.push({ object: hammer, update: (object, time) => { object.rotation.z = -0.45 + Math.sin(time * 1.7) * 0.52; } });
    [-0.55, 0.55].forEach((x) => addMesh(group, new THREE.ConeGeometry(0.17, 0.65, 5), glowMaterial(0xef6b45, 1.8), [x, 0.38, 0.55]));
  } else if (zone.type === "gravity") {
    const vortex = new THREE.Group();
    vortex.position.y = 0.95;
    group.add(vortex);
    addMesh(vortex, new THREE.SphereGeometry(0.28, 18, 12), glowMaterial(zone.color, 2));
    [0.65, 0.92, 1.2].forEach((radius, index) => {
      addMesh(vortex, new THREE.TorusGeometry(radius * scale, 0.045, 7, 32), accent, [0, 0, 0], [index * 0.7, index * 0.45, index * 0.2]);
    });
    animatedParts.push({ object: vortex, update: (object, time) => { object.rotation.y = time * 1.1; object.rotation.z = time * 0.24; } });
  } else {
    [-1, 1].forEach((side) => addMesh(group, new THREE.CylinderGeometry(0.16, 0.22, 1.7, 10), brass, [side * width * 0.62, 0.74, 0]));
    addMesh(group, new THREE.BoxGeometry(width * 1.42, 0.22, 0.34), brass, [0, 1.58, 0]);
    [-0.55, 0, 0.55].forEach((x, index) => addMesh(group, new THREE.ConeGeometry(0.18, index === 1 ? 0.72 : 0.52, 4), glowMaterial(0xf6bd35, 1.25), [x, 1.96 + (index === 1 ? 0.1 : 0), 0]));
  }

  if (zone.type === "launch" && labelIndex === 0) {
    const label = createLabelSprite(zone.label, zone.color, true, true);
    label.userData.trackLabel = true;
    label.position.set(
      -factorySide * width * (0.72 + (labelIndex % 2) * 0.18),
      (2.02 + (labelIndex % 3) * 0.22) * scale,
      0,
    );
    label.scale.multiplyScalar(track.difficulty === "hard" ? 0.66 : 0.78);
    group.add(label);
  }
};

const addSectionArchitecture = (scene: THREE.Scene, track: MarbleTrack) => {
  const width = marbleTrackWidthMeters(track);
  const featuredPieceTypes = new Set<TrackSectionType>();
  track.sections.forEach((section, index) => {
    const progress = (section.startProgress + section.endProgress) / 2;
    const connector = new THREE.Group();
    orientGroupOnTrack(connector, track, section.startProgress);
    scene.add(connector);
    addMesh(
      connector,
      new THREE.BoxGeometry(width * 0.98, 0.085, 0.16),
      metalMaterial(index % 4 === 0 ? 0x77766d : 0x515958, 0.67),
      [0, 0.14, 0],
    );
    [-1, 1].forEach((side) => addMesh(
      connector,
      new THREE.CylinderGeometry(0.055, 0.055, 0.075, 7),
      metalMaterial(0x9b9586, 0.54),
      [side * width * 0.39, 0.2, 0],
    ));
    const group = new THREE.Group();
    orientGroupOnTrack(group, track, progress);
    scene.add(group);
    const hazardous = section.surface === "ice" || section.type === "split"
      || section.grade < -0.115 || Math.abs(section.turn) > 0.21;
    addMesh(
      group,
      new THREE.BoxGeometry(width * 0.86, 0.055, index % 4 === 0 ? 0.23 : 0.12),
      metalMaterial(hazardous ? 0x9c6d48 : 0x676c66, 0.8),
      [0, 0.13, 0],
    );
    if (hazardous) {
      const safetyPaint = new THREE.MeshStandardMaterial({ color: 0xe4a05b, roughness: 0.85 });
      const stripe = new THREE.BoxGeometry(width * 0.23, 0.028, 0.095);
      for (const side of [-1, 1]) {
        for (const offset of [-0.27, 0.27]) {
          addMesh(group, stripe, safetyPaint, [side * width * 0.37, 0.13, offset], [0, side * 0.45, 0]);
        }
      }
    }
    [-1, 1].forEach((side) => {
      addMesh(
        group,
        new THREE.BoxGeometry(0.075, 0.25, 0.42),
        metalMaterial(hazardous ? 0xa17647 : 0x4e5655, 0.65),
        [side * width * 0.48, -0.02, 0],
        [0, 0, side * section.bank * 0.32],
      );
    });
    if (Math.abs(section.elevationDelta) > 0.045 || section.bridgeLift > 0.08) {
      [-1, 1].forEach((side) => addMesh(
        group,
        new THREE.BoxGeometry(0.08, section.bridgeLift > 0.08 ? 0.9 : 0.62, 0.08),
        metalMaterial(0x555850, 0.65),
        [side * width * 0.42, section.bridgeLift > 0.08 ? -0.48 : -0.34, 0],
        [0, 0, side * 0.34],
      ));
      if (section.bridgeLift > 0.08) {
        [-1, 1].forEach((side) => addMesh(
          group,
          new THREE.BoxGeometry(width * 0.76, 0.065, 0.08),
          metalMaterial(side > 0 ? GOLD : 0x506064, 0.22),
          [0, -0.34, side * 0.22],
          [0, 0, side * 0.18],
        ));
      }
    }
    const isFirstOfType = !featuredPieceTypes.has(section.type);
    if (isFirstOfType) {
      group.add(createMarbleTrackPiece3D(section, width));
      featuredPieceTypes.add(section.type);
    }
  });
};

const addObstacle = (
  scene: THREE.Scene,
  track: MarbleTrack,
  type: TrackObstacleType,
  progress: number,
  scale: number,
  animatedParts: AnimatedPart[],
) => {
  const group = new THREE.Group();
  orientGroupOnTrack(group, track, progress);
  group.scale.setScalar(scale);
  scene.add(group);
  const steel = metalMaterial(0x343d3f, 0.2);
  const danger = glowMaterial(0xe95b45, 1.35);

  if (type === "spinner") {
    const spinner = new THREE.Group();
    spinner.position.y = 0.52;
    addMesh(spinner, new THREE.CylinderGeometry(0.18, 0.24, 0.42, 10), steel);
    addMesh(spinner, new THREE.BoxGeometry(1.55, 0.13, 0.18), danger);
    addMesh(spinner, new THREE.BoxGeometry(0.18, 0.13, 1.55), danger);
    group.add(spinner);
    animatedParts.push({ object: spinner, update: (object, time) => { object.rotation.y = time * 2.8; } });
  } else if (type === "bumpers") {
    [[-0.52, -0.28], [0, 0.3], [0.52, -0.2]].forEach(([x, z], index) => {
      addMesh(group, new THREE.CylinderGeometry(0.2, 0.25, 0.36, 12), glowMaterial(index % 2 ? 0xf6bd35 : 0x09e0df, 1.4), [x, 0.32, z]);
      addMesh(group, new THREE.TorusGeometry(0.23, 0.045, 6, 14), steel, [x, 0.48, z], [Math.PI / 2, 0, 0]);
    });
  } else if (type === "gate") {
    [-0.78, 0.78].forEach((x) => addMesh(group, new THREE.BoxGeometry(0.18, 1.15, 0.24), steel, [x, 0.5, 0]));
    const gate = addMesh(group, new THREE.BoxGeometry(1.55, 0.17, 0.18), danger, [0, 0.62, 0]);
    animatedParts.push({ object: gate, update: (object, time) => { object.position.y = 0.45 + (Math.sin(time * 2.5) + 1) * 0.36; } });
  } else if (type === "boost") {
    [-0.42, 0, 0.42].forEach((z) => addArrow(group, "#09e0df", z, 0.72));
  } else if (type === "ice") {
    [-0.48, 0, 0.48].forEach((x, index) => addMesh(group, new THREE.ConeGeometry(0.14, 0.52 + index * 0.12, 5), glassMaterial("#8fe9ff"), [x, 0.3, index % 2 ? 0.2 : -0.18]));
  } else if (type === "portal") {
    const portal = addMesh(group, new THREE.TorusGeometry(0.7, 0.11, 8, 28), glowMaterial(0xd97cff, 1.55), [0, 0.85, 0]);
    animatedParts.push({ object: portal, update: (object, time) => { object.rotation.z = time * 0.8; } });
  } else if (type === "hammer") {
    const pivot = new THREE.Group();
    pivot.position.y = 1.28;
    addMesh(pivot, new THREE.BoxGeometry(0.12, 1.2, 0.12), metalMaterial(0x8c5728, 0.42), [0, -0.55, 0]);
    addMesh(pivot, new THREE.BoxGeometry(0.9, 0.36, 0.42), steel, [0, -1.12, 0]);
    group.add(pivot);
    animatedParts.push({ object: pivot, update: (object, time) => { object.rotation.z = Math.sin(time * 2.1) * 0.75; } });
  } else {
    const funnel = addMesh(group, new THREE.CylinderGeometry(0.72, 0.28, 0.46, 20, 1, true), glowMaterial(0xf6bd35, 0.62), [0, 0.14, 0]);
    animatedParts.push({ object: funnel, update: (object, time) => { object.rotation.y = time * 0.65; } });
  }
};

const addPowerZone = (
  scene: THREE.Scene,
  track: MarbleTrack,
  progress: number,
  color: string,
  labelText: string,
  scale: number,
  animatedParts: AnimatedPart[],
  glowMaterials: THREE.MeshStandardMaterial[],
  showLabel: boolean,
) => {
  const group = new THREE.Group();
  orientGroupOnTrack(group, track, progress);
  group.scale.setScalar(scale);
  scene.add(group);
  const material = glowMaterial(color, 1.7);
  glowMaterials.push(material);
  addMesh(group, new THREE.TorusGeometry(0.58, 0.055, 7, 28), material, [0, 0.16, 0], [Math.PI / 2, 0, 0]);
  const orb = addMesh(group, new THREE.SphereGeometry(0.16, 14, 10), material, [0, 0.72, 0]);
  const halo = addMesh(group, new THREE.TorusGeometry(0.28, 0.035, 6, 20), material, [0, 0.72, 0]);
  if (showLabel) {
    const label = createLabelSprite(labelText, color, true, true);
    label.userData.trackLabel = true;
    label.position.set(0.5, 1.22, 0);
    label.scale.multiplyScalar(0.5);
    group.add(label);
  }
  animatedParts.push({ object: orb, update: (object, time) => { object.position.y = 0.72 + Math.sin(time * 2.8 + progress * 10) * 0.16; } });
  animatedParts.push({ object: halo, update: (object, time) => { object.rotation.z = time * 1.5; object.rotation.y = time * 0.7; } });
};

const addLocalWeather = (
  group: THREE.Group,
  track: MarbleTrack,
  event: MarbleTrackEvent,
  animatedParts: AnimatedPart[],
) => {
  const width = marbleTrackWidthMeters(track);
  const samples = Array.from({ length: 25 }, (_, index) => worldPointAt(track, THREE.MathUtils.lerp(event.startProgress, event.endProgress, index / 24)));
  const anchor = new THREE.Group();
  orientGroupOnTrack(anchor, track, event.progress);
  group.add(anchor);

  const boundary = [samples[0], samples[samples.length - 1]].flatMap(sample => [-1, 1].flatMap(side =>
    [0.39, 0.49].map(distance => sample.position.clone()
      .addScaledVector(sample.normal, side * distance * width).addScaledVector(sample.up, 0.125)),
  ));
  const boundaryColor = event.type === "tornado" ? 0xe9cfa1 : event.color;
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(boundary), new THREE.LineBasicMaterial({ color: boundaryColor })));

  if (event.type === "tornado") {
    addMesh(anchor, new THREE.RingGeometry(width * 0.34, width * 0.45, 32), new THREE.MeshBasicMaterial({
      color: boundaryColor, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide,
    }), [0, 0.097, 0], [-Math.PI / 2, 0, 0]);
    const funnel = new THREE.Group();
    funnel.position.y = 0.13;
    anchor.add(funnel);
    for (let strand = 0; strand < 6; strand += 1) {
      const path = Array.from({ length: 27 }, (_, index) => {
        const rise = index / 26;
        const angle = strand * Math.PI / 3 + rise * Math.PI * 3.8;
        const radius = (0.11 + rise * rise * 1.15) * width * 0.49;
        return new THREE.Vector3(Math.cos(angle) * radius + rise * rise * 0.4, rise * 2.95, Math.sin(angle) * radius);
      });
      const dust = new THREE.MeshBasicMaterial({
        color: strand % 2 ? 0xcab9a1 : 0xf1e8d8, transparent: true, opacity: 0.53, depthWrite: false,
      });
      addMesh(funnel, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 32, 0.033 + strand * 0.006, 4), dust);
    }
    animatedParts.push({ object: funnel, update: (object, time) => {
      object.rotation.y = time * 2.9 + event.progress * 20;
      object.position.x = Math.sin(time * 1.55 + event.progress * 10) * width * 0.14;
    } });
    return;
  }

  const ice = event.type === "freeze";
  const surface = new THREE.MeshStandardMaterial({
    color: ice ? 0x9abcca : 0x427f8e,
    roughness: ice ? 0.58 : 0.31,
    metalness: 0.07,
  });
  addMesh(group, createRibbonGeometry(samples, width * 0.98, 0.086, 0.012), surface);

  const lines = new THREE.BufferGeometry();
  const positions = new THREE.Float32BufferAttribute(new Float32Array(23 * 6), 3);
  lines.setAttribute("position", positions);
  const markings = new THREE.LineSegments(lines, new THREE.LineBasicMaterial({
    color: ice ? 0xd7eef6 : 0xc2edf0, transparent: true, opacity: ice ? 0.77 : 0.64, depthWrite: false,
  }));
  markings.frustumCulled = false;
  group.add(markings);
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const updateMarkings = (time: number) => {
    for (let index = 0; index < 23; index += 1) {
      const sample = samples[1 + index];
      const across = ice
        ? Math.sin(index * 34.8) * 0.36
        : ((index * 0.38197 + time * (0.64 + (index % 3) * 0.11)) % 1 - 0.5) * (event.flowDirection ?? 1) * 0.8;
      from.copy(sample.position).addScaledVector(sample.normal, across * width).addScaledVector(sample.up, 0.096);
      to.copy(from).addScaledVector(sample.normal, width * 0.083 * (ice ? Math.cos(index * 8.6) : event.flowDirection ?? 1))
        .addScaledVector(sample.tangent, ice ? 0.23 : 0.046);
      positions.setXYZ(index * 2, from.x, from.y, from.z);
      positions.setXYZ(index * 2 + 1, to.x, to.y, to.z);
    }
    positions.needsUpdate = true;
  };
  updateMarkings(0);
  if (!ice) {
    animatedParts.push({ object: markings, update: (_object, time) => updateMarkings(time) });
    return;
  }

  const crystalMaterial = new THREE.MeshStandardMaterial({ color: 0xaed9e3, roughness: 0.44, flatShading: true });
  const crystalGeometry = new THREE.OctahedronGeometry(1);
  for (let index = 0; index < 16; index += 1) {
    const side = index % 2 ? 1 : -1;
    const sample = samples[index + 4];
    const point = sample.position.clone().addScaledVector(sample.normal, side * width * 0.47).addScaledVector(sample.up, 0.16);
    const height = 0.08 + (index % 3) * 0.057;
    addMesh(group, crystalGeometry, crystalMaterial, [point.x, point.y, point.z], [0.15, index * 2.4, side * 0.27], [0.075, height, 0.09]);
  }
};

const addTrackEventFeature = (
  scene: THREE.Scene,
  track: MarbleTrack,
  event: MarbleTrackEvent,
  animatedParts: AnimatedPart[],
) => {
  const group = new THREE.Group();
  group.name = `EVT_${event.type}_${event.id}`;
  scene.add(group);
  if (event.startsAtMs === undefined) {
    addLocalWeather(group, track, event, animatedParts);
    return group;
  }
  group.visible = false;
  orientGroupOnTrack(group, track, event.progress);
  const width = marbleTrackWidthMeters(track) * 1.25;
  const eventMaterial = glowMaterial(event.color, 1.2 + event.intensity * 0.35);
  const label = createLabelSprite(event.title.toUpperCase(), event.color, true, true);
  label.userData.trackLabel = true;
  label.position.set(width * 0.66, 1.55, 0);
  label.scale.multiplyScalar(0.55);
  group.add(label);

  if (event.type === "freeze") {
    const ice = addMesh(group, new THREE.BoxGeometry(width * 1.7, 0.045, 1.55), glassMaterial(event.color), [0, 0.1, 0]);
    ice.material.transparent = true;
    [-0.62, 0, 0.62].forEach((offset, index) => {
      const crystal = addMesh(group, new THREE.ConeGeometry(0.12, 0.55 + index * 0.09, 5), glassMaterial(event.color), [offset * width, 0.38, index % 2 ? 0.46 : -0.42]);
      crystal.rotation.z = index % 2 ? 0.12 : -0.12;
    });
  } else if (event.type === "river") {
    const water = addMesh(
      group,
      new THREE.PlaneGeometry(width * 2.25, 2.2, 10, 4),
      new THREE.MeshPhysicalMaterial({ color: event.color, emissive: event.color, emissiveIntensity: 0.42, transparent: true, opacity: 0.58, roughness: 0.12, metalness: 0.08 }),
      [0, 0.13, 0],
      [-Math.PI / 2, 0, 0],
    );
    animatedParts.push({ object: water, update: (object, time) => { object.position.x = Math.sin(time * 1.8 + event.progress * 8) * 0.18; } });
  } else if (event.type === "tornado") {
    const funnel = new THREE.Group();
    funnel.position.y = 0.2;
    group.add(funnel);
    for (let ring = 0; ring < 6; ring += 1) {
      const radius = 0.34 + ring * 0.12;
      addMesh(funnel, new THREE.TorusGeometry(radius, 0.035, 6, 22), eventMaterial, [0, ring * 0.34, 0], [Math.PI / 2, 0, ring * 0.22]);
    }
    animatedParts.push({ object: funnel, update: (object, time) => { object.rotation.y = time * (1.5 + event.intensity); object.position.x = Math.sin(time * 1.1) * 0.24; } });
  } else {
    [-1, 1].forEach((side) => {
      const pylon = addMesh(group, new THREE.ConeGeometry(0.18, 0.75, 5), eventMaterial, [side * width * 0.72, 0.35, 0]);
      pylon.rotation.z = side * 0.16;
    });
    const quakeRing = addMesh(group, new THREE.RingGeometry(width * 0.38, width * 0.46, 28), new THREE.MeshBasicMaterial({ color: event.color, transparent: true, opacity: 0.72, side: THREE.DoubleSide }), [0, 0.12, 0], [-Math.PI / 2, 0, 0]);
    animatedParts.push({ object: quakeRing, update: (object, time) => { const pulse = 1 + Math.sin(time * 7) * 0.16; object.scale.setScalar(pulse); } });
  }
  animatedParts.push({ object: group, update: () => undefined });
  return group;
};

const addStartFinishAndBay = (scene: THREE.Scene, race: PreparedMarbleRace) => {
  const track = race.track;
  const width = marbleTrackWidthMeters(track);
  const start = worldPointAt(track, 0);
  const finish = worldPointAt(track, 1);
  const count = race.racers.length;
  const columns = Math.max(2, Math.ceil(Math.sqrt(count * 1.15)));
  const spacing = count > 150 ? 0.17 : count > 90 ? 0.2 : count > 48 ? 0.24 : count > 20 ? 0.3 : 0.42;
  const rows = Math.ceil(count / columns);
  const bay = new THREE.Group();
  bay.position.copy(start.position);
  bay.rotation.y = Math.atan2(start.tangent.x, start.tangent.z);
  scene.add(bay);
  const bayWidth = Math.max(width * 1.45, columns * spacing + 0.65);
  const bayDepth = rows * spacing + 0.75;
  const paintedSteel = metalMaterial(marbleYards[track.difficulty].metal, .74);
  const burnishedTrim = metalMaterial(marbleYards[track.difficulty].trim, .66);
  const insulatedStone = metalMaterial(0x333b3c, .9);
  addMesh(bay, new THREE.BoxGeometry(bayWidth, 0.35, bayDepth), paintedSteel, [0, -0.28, -bayDepth * 0.55]);
  addMesh(
    bay,
    new THREE.BoxGeometry(Math.max(0.4, bayWidth - 0.24), 0.055, Math.max(0.4, bayDepth - 0.22)),
    insulatedStone,
    [0, -0.075, -bayDepth * 0.55],
  );
  for (let column = 1; column < columns; column += 1) {
    addMesh(
      bay,
      new THREE.BoxGeometry(0.025, 0.035, bayDepth - 0.28),
      glowMaterial(column % 2 === 0 ? 0x09e0df : 0xd49a38, 0.48),
      [(column - columns / 2) * spacing + spacing / 2, -0.035, -bayDepth * 0.55],
    );
  }
  for (let row = 1; row <= rows; row += 1) {
    addMesh(
      bay,
      new THREE.BoxGeometry(bayWidth - 0.28, 0.035, 0.025),
      glowMaterial(row % 2 === 0 ? 0xd49a38 : 0x09e0df, 0.42),
      [0, -0.03, -0.25 - row * spacing],
    );
  }
  addMesh(bay, new THREE.BoxGeometry(bayWidth + 0.16, 0.13, 0.14), metalMaterial(GOLD, 0.18), [0, -0.02, -bayDepth - 0.12]);
  [-1, 1].forEach((side) => addMesh(bay, new THREE.BoxGeometry(0.12, 0.28, bayDepth), metalMaterial(GOLD, 0.18), [side * bayWidth / 2, -0.04, -bayDepth * 0.55]));
  for (const side of [-1, 1]) {
    const shoulder = side * (width * .60 + .16);
    addMesh(bay, new THREE.BoxGeometry(.31, 2.17, .38), paintedSteel, [shoulder, .86, .07]);
    addMesh(bay, new THREE.BoxGeometry(.45, .28, .52), burnishedTrim, [shoulder, 1.86, .07]);
    addMesh(bay, new THREE.BoxGeometry(.32, .92, .15), burnishedTrim, [shoulder - side * .17, .46, -.11], [0, 0, side * -.35]);
  }
  addMesh(bay, new THREE.BoxGeometry(width * 1.38 + .44, .24, .42), paintedSteel, [0, 1.99, .04]);
  for (let lamp = -1; lamp <= 1; lamp += 1) {
    addMesh(bay, new THREE.SphereGeometry(.078, 9, 6), glowMaterial(0xe6b356, .64), [lamp * .27, 1.9, -.197]);
  }
  const startLabel = createLabelSprite(track.closed ? "SALIDA / META" : "SALIDA", "#eee0ba", true, true);
  startLabel.position.set(0, 2.53, 0);
  startLabel.scale.multiplyScalar(1.52);
  bay.add(startLabel);

  const finishGroup = new THREE.Group();
  finishGroup.position.copy(finish.position);
  finishGroup.rotation.y = Math.atan2(finish.tangent.x, finish.tangent.z);
  scene.add(finishGroup);
  const squares = 12;
  for (let index = 0; index < squares; index += 1) {
    addMesh(finishGroup, new THREE.BoxGeometry(width / squares, 0.045, 0.34), metalMaterial(index % 2 ? 0x050708 : 0xf2f2df, 0.4), [-width / 2 + width / squares * (index + 0.5), 0.13, 0]);
  }
  if (track.closed) {
    for (const [index, progress] of [.333, .666].entries()) {
      const sector = new THREE.Group();
      orientGroupOnTrack(sector, track, progress);
      scene.add(sector);
      const lamp = glowMaterial(index === 0 ? 0x16b7a2 : 0xe6b356, .92);
      for (const side of [-1, 1]) {
        addMesh(sector, new THREE.BoxGeometry(.16, 1.34, .16), paintedSteel, [side * width * .65, .56, 0]);
        addMesh(sector, new THREE.BoxGeometry(.24, .36, .26), lamp, [side * width * .65, 1.21, 0]);
      }
      const label = createLabelSprite(`SECTOR ${index + 2}`, "#eee0ba", true);
      label.position.set(0, 1.45, 0);
      sector.add(label);
    }
    return;
  }
  for (const side of [-1, 1]) {
    addMesh(finishGroup, new THREE.BoxGeometry(.31, 2.02, .38), paintedSteel, [side * width * .65, .86, 0]);
    addMesh(finishGroup, new THREE.BoxGeometry(.44, .22, .49), burnishedTrim, [side * width * .65, 1.81, 0]);
  }
  addMesh(finishGroup, new THREE.BoxGeometry(width * 1.47, .23, .29), burnishedTrim, [0, 1.9, 0]);
  const finishLabel = createLabelSprite("META", "#f6dfaa", true, true);
  finishLabel.position.set(0, 2.37, 0);
  finishLabel.scale.multiplyScalar(1.52);
  finishGroup.add(finishLabel);
};

const addEnvironment = (scene: THREE.Scene, track: MarbleTrack, samples: readonly TrackWorldPoint[]) => {
  const yard = marbleYards[track.difficulty];
  const { mapScale } = track;
  scene.background = new THREE.Color(yard.backdrop);
  scene.fog = new THREE.FogExp2(yard.backdrop, 0.0046 / Math.sqrt(mapScale));
  addMarbleFoundry(scene, track, samples.map(sample => sample.position), createSurfaceTexture("concrete"));

  scene.add(new THREE.HemisphereLight(0xd7e5f0, 0x62584d, 1.06));
  const key = new THREE.DirectionalLight(track.difficulty === "hard" ? 0xffe0ba : 0xffefd7, 2.48);
  key.position.set(-9, 21, 12);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -18 * mapScale;
  key.shadow.camera.right = 18 * mapScale;
  key.shadow.camera.top = 15 * mapScale;
  key.shadow.camera.bottom = -15 * mapScale;
  key.shadow.bias = -0.0004;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xb2cfeb, 0.54);
  fill.position.set(10, 10, -12);
  scene.add(fill);
};

const staticPaletteBucket = (material: THREE.Material) => {
  if (
    !(material instanceof THREE.MeshStandardMaterial) ||
    material instanceof THREE.MeshPhysicalMaterial ||
    material.transparent ||
    material.blending !== THREE.NormalBlending ||
    material.vertexColors ||
    material.map ||
    material.normalMap ||
    material.bumpMap ||
    material.roughnessMap ||
    material.metalnessMap ||
    material.alphaMap
  ) return null;
  const emissive = material.emissive.getHex() !== 0;
  const metalness = Math.round(material.metalness * 4) / 4;
  const roughness = Math.round(material.roughness * 4) / 4;
  return {
    kind: emissive ? "emissive" as const : "metal" as const,
    key: `${emissive ? "emissive" : "palette"}:${emissive ? Math.round(material.emissiveIntensity * 4) / 4 : `${metalness}:${roughness}`}:${material.side}:${material.depthWrite ? 1 : 0}`,
    metalness,
    roughness,
  };
};

const materialBatchKey = (material: THREE.Material) => {
  const palette = staticPaletteBucket(material);
  if (palette) return palette.key;
  const value = material as THREE.MeshStandardMaterial;
  return [
    material.type,
    value.color?.getHexString() ?? "none",
    value.emissive?.getHexString() ?? "none",
    value.emissiveIntensity ?? 0,
    value.metalness ?? 0,
    value.roughness ?? 0,
    material.transparent ? 1 : 0,
    material.opacity,
    material.side,
    material.depthWrite ? 1 : 0,
    value.map?.uuid ?? "none",
    value.bumpMap?.uuid ?? "none",
  ].join(":");
};

const batchStaticMeshes = (
  scene: THREE.Scene,
  animatedParts: readonly AnimatedPart[],
  animatedMaterials: readonly THREE.Material[],
  preservedObjects: readonly THREE.Object3D[],
) => {
  scene.updateMatrixWorld(true);
  const dynamicObjects = new Set<THREE.Object3D>(preservedObjects);
  preservedObjects.forEach(object => object.traverse(child => dynamicObjects.add(child)));
  const dynamicMaterials = new Set(animatedMaterials);
  animatedParts.forEach(({ object }) => object.traverse((child) => dynamicObjects.add(child)));
  const groups = new Map<string, THREE.Mesh[]>();

  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || object instanceof THREE.InstancedMesh) return;
    if (dynamicObjects.has(object)) return;
    const material = Array.isArray(object.material) ? null : object.material;
    if (!material || dynamicMaterials.has(material)) return;
    const attributes = Object.keys(object.geometry.attributes).sort().join(",");
    const key = `${materialBatchKey(material)}:${object.geometry.index ? "indexed" : "plain"}:${attributes}:${object.castShadow ? 1 : 0}:${object.receiveShadow ? 1 : 0}`;
    const list = groups.get(key) ?? [];
    list.push(object);
    groups.set(key, list);
  });

  const orphanMaterials = new Set<THREE.Material>();
  groups.forEach((meshes) => {
    if (meshes.length < 2) return;
    const palette = staticPaletteBucket(meshes[0].material as THREE.Material);
    const geometries = meshes.map((mesh) => {
      const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
      if (palette) {
        const sourceMaterial = mesh.material as THREE.MeshStandardMaterial;
        const vertexCount = geometry.getAttribute("position").count;
        const colors = new Float32Array(vertexCount * 3);
        for (let index = 0; index < vertexCount; index += 1) {
          colors[index * 3] = sourceMaterial.color.r;
          colors[index * 3 + 1] = sourceMaterial.color.g;
          colors[index * 3 + 2] = sourceMaterial.color.b;
        }
        geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      }
      return geometry;
    });
    const mergedGeometry = mergeGeometries(geometries, false);
    geometries.forEach((geometry) => geometry.dispose());
    if (!mergedGeometry) return;
    const material = palette?.kind === "emissive"
      ? new THREE.MeshBasicMaterial({
        color: 0xffffff,
        vertexColors: true,
        side: (meshes[0].material as THREE.Material).side,
        depthWrite: (meshes[0].material as THREE.Material).depthWrite,
      })
      : palette
      ? new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        metalness: palette.metalness,
        roughness: palette.roughness,
        side: (meshes[0].material as THREE.Material).side,
        depthWrite: (meshes[0].material as THREE.Material).depthWrite,
      })
      : meshes[0].material as THREE.Material;
    const merged = new THREE.Mesh(mergedGeometry, material);
    merged.castShadow = meshes[0].castShadow;
    merged.receiveShadow = meshes[0].receiveShadow;
    scene.add(merged);
    meshes.forEach((mesh, index) => {
      mesh.parent?.remove(mesh);
      mesh.geometry.dispose();
      if ((palette || index > 0) && !Array.isArray(mesh.material)) orphanMaterials.add(mesh.material);
    });
  });
  scene.userData.orphanMaterials = orphanMaterials;
};

const buildScene = (renderer: THREE.WebGLRenderer, race: PreparedMarbleRace, key: string): MarbleSceneState => {
  const scene = new THREE.Scene();
  scene.environment = getReflectionEnvironment(renderer);
  scene.environmentIntensity = 0.58;
  scene.name = "SC_MarbleRace";
  try {
  const camera = new THREE.OrthographicCamera(-16, 16, 11, -11, 0.1, 90);
  camera.name = "CAM_MarbleRace";
  const followCamera = new THREE.PerspectiveCamera(64, 1, 0.12, 410);
  followCamera.name = "CAM_MarblePOV";
  const animatedParts: AnimatedPart[] = [];
  const glowMaterials: THREE.MeshStandardMaterial[] = [];
  const count = race.racers.length;
  const animateDecorations = count <= 96;
  const samples = createTrackSamples(race.track, count);
  addEnvironment(scene, race.track, samples);
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const trackBounds = new THREE.Box3().setFromPoints(samples.map((sample) => sample.position));
  const bayColumns = Math.max(2, Math.ceil(Math.sqrt(count * 1.15)));
  const baySpacing = count > 150 ? 0.17 : count > 90 ? 0.2 : count > 48 ? 0.24 : count > 20 ? 0.3 : 0.42;
  const bayRows = Math.ceil(count / bayColumns);
  const bayWidth = Math.max(marbleTrackWidthMeters(race.track) * 1.45, bayColumns * baySpacing + 0.65);
  const bayDepth = bayRows * baySpacing + 0.75;
  const bayStart = samples[0];
  const bayPoints: THREE.Vector3[] = [];
  [-1, 1].forEach((side) => {
    [0, 1].forEach((depthStep) => {
      const edge = bayStart.position.clone()
          .addScaledVector(bayStart.normal, side * bayWidth * 0.55)
          .addScaledVector(bayStart.tangent, -bayDepth * (0.05 + depthStep));
      trackBounds.expandByPoint(edge);
      bayPoints.push(edge.addScaledVector(Y_AXIS, 1.6));
    });
  });
  trackBounds.expandByScalar(1.4);
  const contentCenter = trackBounds.getCenter(new THREE.Vector3());
  const contentSize = trackBounds.getSize(new THREE.Vector3());
  const closedTrack = Boolean(race.track.closed);
  const trackSpan = Math.max(contentSize.x, contentSize.z);
  const cameraDepthDirection = bayStart.position.z < contentCenter.z ? -1 : 1;
  const cameraSide = closedTrack || hashText(race.track.seed) % 2 === 0 ? 1 : -1;
  const overviewHeight = closedTrack ? Math.max(90, trackSpan * .98) : 19 + race.track.mapScale * 4.2 + Math.max(0, contentSize.y * 0.82);
  const overviewCameraTarget = new THREE.Vector3(contentCenter.x, Math.max(0.2, contentCenter.y * (closedTrack ? 1 : .42)), contentCenter.z);
  const overviewCameraPosition = new THREE.Vector3(
    contentCenter.x + (closedTrack ? trackSpan * .10 : 11.5 * race.track.mapScale) * cameraSide,
    overviewHeight,
    contentCenter.z + (closedTrack ? trackSpan * .46 : 16.5 * race.track.mapScale) * cameraDepthDirection,
  );
  const cameraForward = overviewCameraTarget.clone().sub(overviewCameraPosition).normalize();
  const cameraRight = cameraForward.clone().cross(Y_AXIS).normalize();
  const overlayClearance = closedTrack ? 0 : Math.min(2.35, contentSize.x * 0.085);
  overviewCameraPosition.addScaledVector(cameraRight, overlayClearance);
  overviewCameraTarget.addScaledVector(cameraRight, overlayClearance);
  const sceneBounds = trackBounds.clone()
    .expandByPoint(new THREE.Vector3(-51 * race.track.mapScale, -2, -45 * race.track.mapScale))
    .expandByPoint(new THREE.Vector3(51 * race.track.mapScale, 5, 45 * race.track.mapScale));
  camera.far = cameraFarDistance(overviewCameraPosition, sceneBounds);
  camera.updateProjectionMatrix();
  const cameraUp = cameraRight.clone().cross(cameraForward).normalize();
  let projectedMinX = Number.POSITIVE_INFINITY;
  let projectedMaxX = Number.NEGATIVE_INFINITY;
  let projectedMinY = Number.POSITIVE_INFINITY;
  let projectedMaxY = Number.NEGATIVE_INFINITY;
  const projectedCorner = new THREE.Vector3();
  [trackBounds.min.x, trackBounds.max.x].forEach((x) => {
    [trackBounds.min.y, trackBounds.max.y].forEach((y) => {
      [trackBounds.min.z, trackBounds.max.z].forEach((z) => {
        projectedCorner.set(x, y, z).sub(overviewCameraTarget);
        const projectedX = projectedCorner.dot(cameraRight);
        const projectedY = projectedCorner.dot(cameraUp);
        projectedMinX = Math.min(projectedMinX, projectedX);
        projectedMaxX = Math.max(projectedMaxX, projectedX);
        projectedMinY = Math.min(projectedMinY, projectedY);
        projectedMaxY = Math.max(projectedMaxY, projectedY);
      });
    });
  });
  const projectedContentWidth = projectedMaxX - projectedMinX;
  const projectedContentHeight = projectedMaxY - projectedMinY;
  camera.position.copy(overviewCameraPosition);
  camera.lookAt(overviewCameraTarget);
  const fitOverview = closedTrack ? raceOverviewFrame(camera, overviewCameraTarget, [
    ...bayPoints,
    ...samples.flatMap(({ position, normal, widthScale }) => [-1, 1].map(side => position.clone()
      .addScaledVector(normal, side * (marbleTrackWidthMeters(race.track) / 2 + .9) * widthScale)
      .addScaledVector(Y_AXIS, .45))),
  ], .085) : undefined;
  addTrackBody(scene, race.track, samples, count > 96);
  race.track.zones.forEach((zone, zoneIndex) => addZoneFeature(
    scene,
    race.track,
    zone,
    animatedParts,
    glowMaterials,
    race.racers.length <= 96,
    zoneIndex,
  ));
  addSectionArchitecture(scene, race.track);
  race.track.obstacles.forEach((obstacle) => addObstacle(
    scene,
    race.track,
    obstacle.type,
    obstacle.progress,
    obstacle.scale * (race.track.difficulty === "hard" ? 0.78 : race.track.difficulty === "medium" ? 0.9 : 1),
    animatedParts,
  ));
  race.track.powerZones.forEach((zone) => addPowerZone(
    scene,
    race.track,
    zone.progress,
    zone.color,
    powerLabels[zone.power],
    zone.scale * (race.track.powerZones.length > 6 ? 0.54 : 0.84),
    animatedParts,
    glowMaterials,
    false,
  ));
  const weatherAnimations: AnimatedPart[] = [];
  const weatherFeatures = race.track.events.map(event => ({ event, group: addTrackEventFeature(scene, race.track, event, weatherAnimations) }));
  addStartFinishAndBay(scene, race);

  const sphereDetail = count > 150 ? [9, 6] : count > 100 ? [11, 7] : count > 40 ? [16, 10] : [18, 10];
  const sphere = new THREE.SphereGeometry(1, sphereDetail[0], sphereDetail[1]);
  const racerBodies: MarbleSceneState["racerBodies"] = [];
  const racerMeshes = marbleFinishes.flatMap(finish => {
    const entries = race.racers.map((racer, index) => ({ racer, index })).filter(({ racer }) => marbleFinish(racer.number).id === finish.id);
    if (!entries.length) return [];
    const material = new THREE.MeshPhysicalMaterial({
      map: createMarbleSurfaceTexture(finish.id), roughness: finish.roughness, metalness: finish.metalness,
      envMapIntensity: finish.reflection, clearcoat: finish.clearcoat, clearcoatRoughness: .19, specularIntensity: .85, ior: 1.48,
    });
    const mesh = new THREE.InstancedMesh(sphere, material, entries.length);
    mesh.name = `Marble-${finish.id}`;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    entries.forEach(({ racer, index }, slot) => {
      mesh.setColorAt(slot, new THREE.Color(racer.color));
      racerBodies[index] = { mesh, slot };
    });
    scene.add(mesh);
    return [mesh];
  });

  const racerShadows = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.MeshBasicMaterial({
      color: 0x111017,
      alphaMap: createContactShadowTexture(),
      transparent: true,
      opacity: count > 100 ? .33 : .47,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    count,
  );
  racerShadows.name = "FX_MarbleBlobShadows";
  racerShadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  racerShadows.frustumCulled = false;
  racerShadows.renderOrder = 3;
  scene.add(racerShadows);

  const racerRings = new THREE.InstancedMesh(
    new THREE.TorusGeometry(1, 0.09, 5, 18),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: count > 100 ? 0.42 : 0.23,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    count,
  );
  racerRings.name = "FX_MarbleFloorRings";
  racerRings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  race.racers.forEach((racer, index) => racerRings.setColorAt(index, new THREE.Color(racer.accent)));
  if (racerRings.instanceColor) racerRings.instanceColor.needsUpdate = true;
  racerRings.frustumCulled = false;
  racerRings.renderOrder = 4;
  scene.add(racerRings);

  const locatorGeometry = new THREE.BufferGeometry();
  locatorGeometry.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
  locatorGeometry.setAttribute("color", new THREE.Float32BufferAttribute(
    race.racers.flatMap((racer) => {
      const color = new THREE.Color(racer.accent);
      return [color.r, color.g, color.b];
    }),
    3,
  ));
  const racerLocators = new THREE.Points(locatorGeometry, new THREE.PointsMaterial({
    size: count > 100 ? 5 : count > 32 ? 6 : 8,
    map: createMarbleLocatorTexture(),
    vertexColors: true,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    alphaTest: 0.015,
    sizeAttenuation: false,
    toneMapped: false,
  }));
  racerLocators.frustumCulled = false;
  racerLocators.renderOrder = 20;
  scene.add(racerLocators);

  const racerLabels = count <= 18
    ? race.racers.map((racer) => {
      const label = createLabelSprite(`${racer.previousWinner ? "♛  " : ""}${racer.number}  ${racer.participant.name}`, racer.accent, true);
      label.scale.multiplyScalar(0.88);
      scene.add(label);
      return label;
    })
    : [];
  const trackLabels: THREE.Sprite[] = [];
  scene.traverse((object) => {
    if (object instanceof THREE.Sprite && object.userData.trackLabel === true) trackLabels.push(object);
  });

  const winnerLabel = count > 18
    ? createLabelSprite(`♛  ${race.selected.number}  ${race.selected.participant.name}`, race.selected.accent, false)
    : null;
  if (winnerLabel) {
    winnerLabel.visible = false;
    winnerLabel.scale.multiplyScalar(0.76);
    scene.add(winnerLabel);
  }

  const winnerCrowns = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.19, 0.27, 0.25, 5, 1, true),
    glowMaterial(0xffc52f, 1.7),
    count,
  );
  winnerCrowns.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  winnerCrowns.frustumCulled = false;
  scene.add(winnerCrowns);

  const selectedRing = addMesh(scene, new THREE.TorusGeometry(0.36, 0.055, 7, 28), glowMaterial(0xffec9b, 2), [0, -20, 0], [Math.PI / 2, 0, 0]);
  selectedRing.visible = false;
  const followBeacon = addMesh(
    scene,
    new THREE.RingGeometry(0.34, 0.47, 32),
    new THREE.MeshBasicMaterial({ color: 0x5ffff7, transparent: true, opacity: 0.7, depthTest: false, side: THREE.DoubleSide }),
    [0, -20, 0],
  );
  followBeacon.visible = false;
  followBeacon.renderOrder = 24;
  animatedParts.forEach(({ object }) => object.traverse((child) => {
    if (child instanceof THREE.Mesh) child.castShadow = false;
  }));
  const activeAnimatedParts = animateDecorations ? [...animatedParts, ...weatherAnimations] : weatherAnimations;
  const activeGlowMaterials = animateDecorations ? glowMaterials : [];
  batchStaticMeshes(scene, activeAnimatedParts, activeGlowMaterials, [
    ...weatherFeatures.map(feature => feature.group),
    ...racerMeshes,
    racerRings,
    racerShadows,
    winnerCrowns,
    selectedRing,
    followBeacon,
  ]);
  const cameraCollider = createCameraTrackCollider(samples, marbleTrackWidthMeters(race.track));
  const cameraSourceObjects: THREE.Mesh[] = [cameraCollider];
  const dynamicCameraObjects = new Set<THREE.Object3D>();
  animatedParts.forEach(({ object }) => object.traverse((child) => dynamicCameraObjects.add(child)));
  weatherFeatures.forEach(({ group }) => group.traverse(child => dynamicCameraObjects.add(child)));
  scene.updateMatrixWorld(true);
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || object instanceof THREE.InstancedMesh || object.userData.cameraTerrain || dynamicCameraObjects.has(object)) return;
    if (object === selectedRing || object === followBeacon) return;
    const material = object.material;
    if (!Array.isArray(material) && !material.transparent) cameraSourceObjects.push(object);
  });
  const cameraSolidObjects = createCameraCollisionCells(cameraSourceObjects);
  renderer.shadowMap.enabled = count <= 48;
  renderer.shadowMap.autoUpdate = count <= 48;
  return {
    key,
    raceIdentity: race,
    renderer,
    scene,
    camera,
    followCamera,
    racerBodies,
    racerMeshes,
    racerRings,
    racerShadows,
    racerLocators,
    racerLabels,
    trackLabels,
    winnerLabel,
    winnerCrowns,
    selectedRing,
    followBeacon,
    trackSamples: samples,
    cameraPathDistances: measureCameraPath(samples),
    cameraCollider,
    cameraSolidObjects,
    cameraRaycaster: new THREE.Raycaster(),
    cameraHits: [],
    cameraSightOrigin: new THREE.Vector3(),
    cameraCandidate: new THREE.Vector3(),
    startPoint: samples[0],
    motionPoint: createEmptyWorldPoint(),
    lookAheadPoint: createEmptyWorldPoint(),
    cameraAnchorPoint: createEmptyWorldPoint(),
    matrix: new THREE.Matrix4(),
    quaternion: new THREE.Quaternion(),
    scaleVector: new THREE.Vector3(),
    positionVector: new THREE.Vector3(),
    stagingVector: new THREE.Vector3(),
    labelVector: new THREE.Vector3(),
    contentCenter,
    followCameraTarget: new THREE.Vector3(),
    followAnchorPosition: new THREE.Vector3(),
    followFocus: new THREE.Vector3(),
    followCameraForward: new THREE.Vector3(0, 0, 1),
    racerPositions: race.racers.map(() => new THREE.Vector3()),
    activeFollowRacerId: null,
    broadcastAnchor: 0,
    contentWidth: contentSize.x,
    contentDepth: contentSize.z,
    projectedContentWidth,
    projectedContentHeight,
    fitOverview,
    animatedParts: activeAnimatedParts,
    weatherFeatures,
    glowMaterials: activeGlowMaterials,
    participantCount: count,
    reducedMotion,
    shadowReady: false,
    resolutionScale: 1,
    lastRenderAt: 0,
    averageFrameMs: 16.7,
    slowFrames: 0,
    fastFrames: 0,
    lastEffectsAt: Number.NEGATIVE_INFINITY,
    lastMetricsAt: Number.NEGATIVE_INFINITY,
    width: 0,
    height: 0,
  };
  } catch (error) {
    try {
      disposeScene(scene);
    } catch {
      // El error original de construcción debe llegar al componente para activar fallback.
    }
    throw error;
  }
};

const disposeScene = (scene: THREE.Scene) => {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  scene.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Sprite || object instanceof THREE.Points) {
      if ("geometry" in object && object.geometry instanceof THREE.BufferGeometry) geometries.add(object.geometry);
      const material = object.material;
      const objectMaterials = Array.isArray(material) ? material : [material];
      objectMaterials.forEach((entry) => {
        if (entry) materials.add(entry);
      });
    }
  });
  const orphanMaterials = scene.userData.orphanMaterials as Set<THREE.Material> | undefined;
  orphanMaterials?.forEach((material) => materials.add(material));
  materials.forEach((material) => {
    Object.values(material).forEach((value) => {
      if (value instanceof THREE.Texture) textures.add(value);
    });
  });
  textures.forEach((texture) => texture.dispose());
  materials.forEach((material) => material.dispose());
  geometries.forEach((geometry) => geometry.dispose());
};

const releaseSceneState = (canvas: HTMLCanvasElement, state: MarbleSceneState) => {
  if (sceneStates.get(canvas) === state) sceneStates.delete(canvas);
  state.cameraCollider.geometry.dispose();
  state.cameraCollider.material.dispose();
  state.cameraSolidObjects.forEach((object) => { object.geometry.dispose(); (object.material as THREE.Material).dispose(); });
  try {
    disposeScene(state.scene);
  } catch {
    // El contexto también debe liberarse si un recurso de terceros falla al desecharse.
  }
  try {
    disposeReflectionEnvironment(state.renderer);
    state.renderer.dispose();
  } catch {
    // La API pública de dispose es deliberadamente idempotente y segura tras fallo parcial.
  }
};

const createRenderer = (canvas: HTMLCanvasElement, participantCount: number) => {
  const renderer = createRaceRenderer(canvas, participantCount <= 96);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  return renderer;
};

const sceneKey = (race: PreparedMarbleRace) => `${race.track.signature}:${race.racers.map((racer) => `${racer.id}-${racer.participant.name}-${racer.previousWinner ? "c" : "n"}`).join("|")}`;

const ensureState = (canvas: HTMLCanvasElement, race: PreparedMarbleRace) => {
  const current = sceneStates.get(canvas);
  if (current?.raceIdentity === race) return current;
  const key = sceneKey(race);
  let renderer: THREE.WebGLRenderer | undefined;
  try {
    renderer = current?.renderer ?? createRenderer(canvas, race.racers.length);
    if (current) {
      sceneStates.delete(canvas);
      current.cameraCollider.geometry.dispose();
      current.cameraCollider.material.dispose();
      current.cameraSolidObjects.forEach((object) => { object.geometry.dispose(); (object.material as THREE.Material).dispose(); });
      disposeScene(current.scene);
    }
    const next = buildScene(renderer, race, key);
    canvas.dataset.renderQuality = "high";
    sceneStates.set(canvas, next);
    return next;
  } catch (error) {
    sceneStates.delete(canvas);
    try {
      if (renderer) { disposeReflectionEnvironment(renderer); renderer.dispose(); }
    } catch {
      // El error original de construcción conserva prioridad para activar el fallback.
    }
    throw error;
  }
};

const resizeRenderer = (state: MarbleSceneState, canvas: HTMLCanvasElement) => {
  const bounds = canvas.getBoundingClientRect();
  const width = Math.max(1, Math.round(bounds.width));
  const height = Math.max(1, Math.round(bounds.height));
  if (state.width === width && state.height === height) return;
  state.width = width;
  state.height = height;
  const pixelRatioLimit = state.participantCount > 150 ? 0.95 : state.participantCount > 96 ? 1.1 : state.participantCount > 48 ? 1.3 : 1.55;
  state.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioLimit) * state.resolutionScale);
  state.renderer.setSize(width, height, false);
  const aspect = width / height;
  if (state.fitOverview) {
    state.fitOverview(aspect);
  } else {
    const viewHeight = Math.min(Math.max(12, state.projectedContentHeight, state.projectedContentWidth * .96 / aspect), 160);
    const viewWidth = viewHeight * aspect;
    state.camera.left = -viewWidth / 2;
    state.camera.right = viewWidth / 2;
    state.camera.top = viewHeight / 2;
    state.camera.bottom = -viewHeight / 2;
    state.camera.updateProjectionMatrix();
  }
  state.followCamera.aspect = aspect;
  state.followCamera.updateProjectionMatrix();
};

const updateRacers = (
  state: MarbleSceneState,
  race: PreparedMarbleRace,
  elapsedMs: number,
  phase: MarbleRaceVisualPhase,
) => {
  const count = race.racers.length;
  const baseRadius = count > 150 ? 0.085 : count > 90 ? 0.105 : count > 48 ? 0.13 : count > 22 ? 0.16 : 0.22;
  const columns = Math.max(2, Math.ceil(Math.sqrt(count * 1.15)));
  const spacing = count > 150 ? 0.17 : count > 90 ? 0.2 : count > 48 ? 0.24 : count > 20 ? 0.3 : 0.42;
  const start = state.startPoint;
  const matrix = state.matrix;
  const quaternion = state.quaternion;
  const scale = state.scaleVector;
  const introMs = state.reducedMotion ? 0 : 1400;
  const raceElapsed = phase === "ready" ? 0 : Math.max(0, elapsedMs - introMs);
  const launchBlend = phase === "ready" ? 0 : Math.min(1, raceElapsed / 900);
  const smoothLaunch = launchBlend * launchBlend * (3 - 2 * launchBlend);
  const selectedIndex = race.racers.findIndex((racer) => racer.id === race.selected.id);
  const trackWidth = marbleTrackWidthMeters(race.track);
  const laneSpread = trackWidth * 0.29;
  const locatorPositions = state.racerLocators.geometry.getAttribute("position") as THREE.BufferAttribute;

  race.racers.forEach((racer, index) => {
    const marbleState = getMarbleMotion(racer, race.track, raceElapsed);
    const trackPoint = sampleWorldPoint(state.trackSamples, marbleState.progress, state.motionPoint);
    const row = Math.floor(index / columns);
    const column = index % columns;
    const radius = baseRadius * marbleState.radiusScale;
    const laneLimit = Math.max(0, trackWidth * trackPoint.widthScale / 2 - radius - 0.07) + marbleState.recoveryLift * 0.83;
    const laneOffset = THREE.MathUtils.clamp(racer.lane * laneSpread * trackPoint.widthScale + marbleState.lateralImpulse * 0.22, -laneLimit, laneLimit);
    const lift = Math.max(0, marbleState.verticalOffset + marbleState.recoveryLift);
    const racingPosition = state.positionVector.copy(trackPoint.position)
      .addScaledVector(trackPoint.normal, laneOffset)
      .addScaledVector(trackPoint.up, radius + 0.17 + lift);
    const stagingPosition = state.stagingVector.copy(start.position)
      .addScaledVector(start.normal, (column - (columns - 1) / 2) * spacing)
      .addScaledVector(start.tangent, -(row + 0.75) * spacing)
      .addScaledVector(start.up, radius + 0.17)
      .lerp(racingPosition, smoothLaunch);
    state.racerPositions[index].copy(stagingPosition);
    quaternion.setFromAxisAngle(trackPoint.normal, state.reducedMotion ? 0 : marbleState.spinAngle);
    scale.setScalar(radius);
    matrix.compose(stagingPosition, quaternion, scale);
    const body = state.racerBodies[index];
    body.mesh.setMatrixAt(body.slot, matrix);
    const shadowScale = radius * 1.38 * THREE.MathUtils.clamp(1 - lift * 1.8, 0.42, 1);
    quaternion.setFromUnitVectors(Z_AXIS, trackPoint.up);
    const contactPosition = state.labelVector.copy(stagingPosition).addScaledVector(
      trackPoint.up,
      -(radius + 0.158 + lift * smoothLaunch),
    );
    matrix.compose(
      contactPosition,
      quaternion,
      scale.set(shadowScale, shadowScale, 1),
    );
    state.racerShadows.setMatrixAt(index, matrix);
    matrix.compose(
      contactPosition.addScaledVector(trackPoint.up, 0.012),
      quaternion,
      scale.setScalar(radius * (count > 100 ? 1.42 : 1.62)),
    );
    state.racerRings.setMatrixAt(index, matrix);
    locatorPositions.setXYZ(index, stagingPosition.x, stagingPosition.y, stagingPosition.z);
    if (state.racerLabels[index]) {
      state.racerLabels[index].position.copy(
        state.labelVector.copy(stagingPosition).addScaledVector(trackPoint.up, radius + 0.42),
      );
      state.racerLabels[index].visible = phase === "finished" ? index === selectedIndex : phase === "racing" && race.racers.length <= 6;
    }
    if (racer.previousWinner) {
      quaternion.setFromUnitVectors(Y_AXIS, trackPoint.up);
      matrix.compose(
        state.labelVector.copy(stagingPosition).addScaledVector(trackPoint.up, radius + 0.38),
        quaternion,
        scale.setScalar(Math.max(0.52, radius * 2.6)),
      );
      state.winnerCrowns.setMatrixAt(index, matrix);
    } else {
      matrix.compose(state.labelVector.set(0, -30, 0), quaternion.identity(), scale.setScalar(0.001));
      state.winnerCrowns.setMatrixAt(index, matrix);
    }
    if (phase === "finished" && index === selectedIndex) {
      state.selectedRing.visible = true;
      state.selectedRing.position.copy(stagingPosition).addScaledVector(trackPoint.up, -(radius + 0.11));
      state.selectedRing.quaternion.setFromUnitVectors(Z_AXIS, trackPoint.up);
      state.selectedRing.scale.setScalar(state.reducedMotion ? 1.08 : 1 + Math.sin(elapsedMs / 180) * 0.12);
      if (state.winnerLabel) {
        state.winnerLabel.visible = true;
        state.winnerLabel.position.copy(stagingPosition).addScaledVector(trackPoint.up, radius + 0.72);
      }
    }
  });
  if (phase !== "finished") {
    state.selectedRing.visible = false;
    if (state.winnerLabel) state.winnerLabel.visible = false;
  }
  state.racerMeshes.forEach(mesh => { mesh.instanceMatrix.needsUpdate = true; });
  state.racerRings.instanceMatrix.needsUpdate = true;
  state.racerShadows.instanceMatrix.needsUpdate = true;
  state.winnerCrowns.instanceMatrix.needsUpdate = true;
  locatorPositions.needsUpdate = true;
};

export const drawMarbleRace3D = (
  canvas: HTMLCanvasElement,
  race: PreparedMarbleRace,
  elapsedMs: number,
  phase: MarbleRaceVisualPhase,
  followRacerId: string | null = null,
  followCameraStyle: MarbleFollowCameraStyle = "chase",
) => {
  let state: MarbleSceneState | undefined;
  try {
    state = ensureState(canvas, race);
    const renderAt = performance.now();
    if (phase === "racing" && state.lastRenderAt > 0) {
      const frameInterval = renderAt - state.lastRenderAt;
      state.averageFrameMs = state.averageFrameMs * 0.9 + Math.min(50, frameInterval) * 0.1;
      if (state.averageFrameMs > 19 || frameInterval > 24) {
        state.slowFrames = Math.min(24, state.slowFrames + 2);
        state.fastFrames = 0;
      } else {
        state.slowFrames = Math.max(0, state.slowFrames - 1);
        state.fastFrames = frameInterval < 18.5 ? Math.min(300, state.fastFrames + 1) : 0;
      }
      if (state.slowFrames >= 12 && state.resolutionScale > 0.68) {
        state.resolutionScale = state.resolutionScale > 0.9 ? 0.82 : 0.68;
        state.width = 0;
        canvas.dataset.renderQuality = state.resolutionScale < 0.75 ? "performance" : "balanced";
        state.slowFrames = 0;
        state.fastFrames = 0;
      } else if (state.fastFrames >= 240 && state.resolutionScale < 1) {
        state.resolutionScale = state.resolutionScale < 0.8 ? 0.82 : 1;
        state.width = 0;
        canvas.dataset.renderQuality = state.resolutionScale === 1 ? "high" : "balanced";
        state.slowFrames = 0;
        state.fastFrames = 0;
      }
    }
    const cameraDeltaMs = state.lastRenderAt > 0 ? Math.max(0, renderAt - state.lastRenderAt) : 16.67;
    state.lastRenderAt = renderAt;
    resizeRenderer(state, canvas);
    const elapsedSeconds = elapsedMs / 1000;
    const reducedMotion = state.reducedMotion;
    const effectsIntervalMs = state.participantCount > 120 ? 33 : state.participantCount > 72 ? 22 : 0;
    if (elapsedMs < state.lastEffectsAt || effectsIntervalMs === 0 || elapsedMs - state.lastEffectsAt >= effectsIntervalMs) {
      if (!reducedMotion) state.animatedParts.forEach(({ object, update }) => update(object, elapsedSeconds));
      state.glowMaterials.forEach((material, index) => {
        material.emissiveIntensity = reducedMotion ? 0.5 : 0.5 + Math.sin(elapsedSeconds * 2.25 + index * 0.7) * 0.1;
      });
      state.lastEffectsAt = elapsedMs;
    }
    updateRacers(state, race, elapsedMs, phase);
    const introMs = state.reducedMotion ? 0 : 1400;
    const followIndex = followRacerId
      ? race.racers.findIndex((racer) => racer.id === followRacerId)
      : -1;
    const followActive = phase === "racing" && elapsedMs >= introMs && followIndex >= 0;
    const weatherElapsed = phase === "racing" ? Math.max(0, elapsedMs - introMs) : -1;
    let visibleWeather = "none";
    state.weatherFeatures.forEach(({ event, group }) => {
      if (event.startsAtMs === undefined) return;
      const strength = marbleWeatherEnvelope(event, weatherElapsed);
      group.visible = strength > 0.002;
      if (!group.visible) return;
      visibleWeather = event.type;
      const watched = race.racers[followActive ? followIndex : Math.floor(race.racers.length / 2)];
      const progress = getMarbleMotion(watched, race.track, weatherElapsed).progress;
      orientGroupOnTrack(group, race.track, progress);
      group.scale.setScalar(reducedMotion ? 1 : 0.25 + strength * 0.75);
    });
    canvas.dataset.weatherEvent = visibleWeather;
    let renderCamera: THREE.Camera = state.camera;
    if (followActive) {
      const followedRacer = race.racers[followIndex];
      const raceElapsed = Math.max(0, elapsedMs - introMs);
      const motion = getMarbleMotion(followedRacer, race.track, raceElapsed);
      const shot = followCameraStyle === "broadcast" ? broadcastShot(raceElapsed, state.reducedMotion) : undefined;
      const followIdentity = `${followRacerId}:${followCameraStyle}${shot ? `:${shot.cut}` : ""}`;
      const trackPoint = sampleWorldPoint(state.trackSamples, motion.progress, state.motionPoint);
      const lookAheadProgress = offsetCameraProgress(state.cameraPathDistances, motion.progress, 4);
      const lookAheadPoint = sampleWorldPoint(state.trackSamples, lookAheadProgress, state.lookAheadPoint);
      const followedRadius = race.racers.length > 150 ? 0.085 : race.racers.length > 90 ? 0.105 : race.racers.length > 48 ? 0.13 : race.racers.length > 22 ? 0.16 : 0.22;
      const framing = marbleChaseFraming(trackPoint.tangent.dot(lookAheadPoint.tangent), followedRadius);
      const followDistance = framing.distance;
      if (shot && state.activeFollowRacerId !== followIdentity) {
        state.broadcastAnchor = offsetCameraProgress(state.cameraPathDistances, motion.progress, 7 * shot.span);
      }
      const cameraAnchorProgress = shot ? state.broadcastAnchor : offsetCameraProgress(state.cameraPathDistances, motion.progress, -followDistance);
      const cameraAnchorPoint = sampleWorldPoint(state.trackSamples, cameraAnchorProgress, state.cameraAnchorPoint);
      const launchRetreat = followCameraStyle === "chase"
        ? Math.max(0, followDistance - trackPoint.position.distanceTo(cameraAnchorPoint.position)) * (cameraAnchorProgress === 0 ? 1 : 0)
        : 0;
      const cameraSide = hashText(followedRacer.id) % 2 === 0 ? 1 : -1;
      state.followCameraForward.copy(trackPoint.tangent).lerp(lookAheadPoint.tangent, 0.62).normalize();
      if (followCameraStyle !== "onboard") {
        state.followCameraForward.y = 0;
        if (state.followCameraForward.lengthSq() < 0.01) state.followCameraForward.copy(Z_AXIS);
        state.followCameraForward.normalize();
      }
      // Follow the racing lane even when the ball bounces or leaves the deck.
      const followFocus = state.followFocus.copy(trackPoint.position)
        .addScaledVector(trackPoint.normal, followedRacer.lane * marbleTrackWidthMeters(race.track) * 0.29)
        .addScaledVector(trackPoint.up, followedRadius + 0.17);
      const cameraDistance = followCameraStyle === "onboard"
        ? -followedRadius * 1.2
        : followCameraStyle === "trackside"
          ? 2.8
        : followCameraStyle === "aerial"
          ? 9.4
          : 0;
      const cameraHeight = shot ? Math.max(3.7, 10 * shot.height) : followCameraStyle === "onboard"
        ? followedRadius + 0.32
        : followCameraStyle === "trackside"
          ? 4.3 + followedRadius
        : followCameraStyle === "aerial"
          ? 8
          : framing.height + followedRadius;
      const cameraShoulder = shot ? 7.6 * shot.side : followCameraStyle === "onboard"
        ? 0
        : cameraSide * (
          followCameraStyle === "trackside"
            ? 6.2
            : followCameraStyle === "aerial" ? 1.8 : 0.75
        );
      const desiredPosition = state.positionVector.copy(
        followCameraStyle === "chase" || shot ? cameraAnchorPoint.position : followFocus,
      )
        .addScaledVector(followCameraStyle === "chase" ? cameraAnchorPoint.up : trackPoint.up, cameraHeight)
        .addScaledVector(state.followCameraForward, -cameraDistance)
        .addScaledVector(cameraAnchorPoint.tangent, -launchRetreat)
        .addScaledVector(followCameraStyle === "chase" || shot ? cameraAnchorPoint.normal : trackPoint.normal, cameraShoulder);
      const minimumCameraHeight = followCameraStyle === "onboard"
        ? trackPoint.position.y + followedRadius * 2 + 0.32
        : followCameraStyle === "chase"
        ? Math.max(1.5, cameraAnchorPoint.position.y + 1.65)
        : Math.max(followFocus.y + 4.45, 4.8);
      desiredPosition.y = Math.max(desiredPosition.y, minimumCameraHeight);
      let underpassActive = false;
      if (followCameraStyle !== "aerial") {
        const overheadTrackY = findOverheadTrackY(
          state.trackSamples,
          cameraAnchorProgress,
          cameraAnchorPoint.position.y,
          desiredPosition.x,
          desiredPosition.z,
          followCameraStyle === "trackside" ? 4.1 : 3.6,
        );
        if (Number.isFinite(overheadTrackY)) {
          const minimumCameraY = Math.max(1.85, cameraAnchorPoint.position.y + 1.08);
          const underDeckY = overheadTrackY - 1.12;
          if (underDeckY >= minimumCameraY) {
            const nextCameraY = Math.min(desiredPosition.y, underDeckY);
            underpassActive = nextCameraY < desiredPosition.y - 0.08;
            desiredPosition.y = nextCameraY;
          }
        }
      }
      canvas.dataset.cameraOcclusionGuard = underpassActive ? "underpass" : "clear";
      const desiredTarget = state.stagingVector.copy(followFocus)
        .lerp(
          lookAheadPoint.position,
          shot ? .16 : followCameraStyle === "onboard" ? 1 : followCameraStyle === "trackside" ? 0.2 : followCameraStyle === "aerial" ? 0.18 : framing.anticipation,
        )
        .addScaledVector(trackPoint.up, followCameraStyle === "chase" ? 0.08 : followedRadius * 0.45 + (followCameraStyle === "onboard" ? 0.58 : 0.24));
      state.cameraSightOrigin.copy(followFocus).addScaledVector(trackPoint.up, followedRadius + 0.28);
      if (followCameraStyle !== "aerial") {
        constrainCameraSightline(state.cameraSightOrigin, desiredPosition, state.cameraSolidObjects, state.cameraRaycaster, state.cameraHits);
        // A tight curve may hide a trailing camera. Prefer a clear high shoulder
        // before retracting all the way into the marble or its guardrail.
        if (followCameraStyle === "chase" && desiredPosition.distanceToSquared(state.cameraSightOrigin) < 6.25) {
          let bestDistance = desiredPosition.distanceTo(state.cameraSightOrigin);
          for (const pose of CAMERA_CLEARANCE_POSES) {
            const candidate = state.cameraCandidate.copy(state.cameraSightOrigin)
              .addScaledVector(state.followCameraForward, -pose.back)
              .addScaledVector(trackPoint.normal, pose.side)
              .addScaledVector(Y_AXIS, pose.height);
            constrainCameraSightline(state.cameraSightOrigin, candidate, state.cameraSolidObjects, state.cameraRaycaster, state.cameraHits);
            const clearDistance = candidate.distanceTo(state.cameraSightOrigin) - Math.abs(pose.side) * 0.12;
            if (clearDistance > bestDistance + 0.2) {
              bestDistance = clearDistance;
              desiredPosition.copy(candidate);
            }
          }
        }
      }
      if (state.activeFollowRacerId !== followIdentity) {
        state.followCamera.position.copy(desiredPosition);
        state.followCameraTarget.copy(desiredTarget);
        state.racerLabels.forEach((label) => { label.visible = false; });
      } else {
        if (!shot) translateMarbleCamera(state.followCamera.position, state.followCameraTarget, state.followAnchorPosition, trackPoint.position);
        const cameraResponse = marbleCameraResponse(cameraDeltaMs, followCameraStyle === "onboard" ? 80 : 145, state.reducedMotion);
        state.followCamera.position.lerp(desiredPosition, cameraResponse);
        state.followCameraTarget.lerp(desiredTarget, Math.min(1, cameraResponse * 1.28));
      }
      state.followAnchorPosition.copy(trackPoint.position);
      if (followCameraStyle !== "aerial") {
        const cameraCeilingY = findOverheadTrackY(
          state.trackSamples,
          cameraAnchorProgress,
          cameraAnchorPoint.position.y,
          state.followCamera.position.x,
          state.followCamera.position.z,
          1.9,
        );
        const forcedUnderDeckY = cameraCeilingY - 1.05;
        if (
          Number.isFinite(cameraCeilingY)
          && forcedUnderDeckY > state.followCameraTarget.y + 0.52
          && state.followCamera.position.y > forcedUnderDeckY
        ) {
          state.followCamera.position.y = forcedUnderDeckY;
          canvas.dataset.cameraOcclusionGuard = "underpass";
        }
        if (constrainCameraSightline(state.cameraSightOrigin, state.followCamera.position, state.cameraSolidObjects, state.cameraRaycaster, state.cameraHits)) {
          canvas.dataset.cameraOcclusionGuard = "obstacle";
        }
      }
      const desiredFov = shot ? 66 / Math.sqrt(shot.zoom) : FOLLOW_CAMERA_FOV[followCameraStyle];
      if (state.followCamera.fov !== desiredFov) {
        state.followCamera.fov = desiredFov;
        state.followCamera.updateProjectionMatrix();
      }
      state.followCamera.lookAt(state.followCameraTarget);
      state.followCamera.updateMatrixWorld(true);
      const projectedRacer = state.labelVector.copy(followFocus).project(state.followCamera);
      // A retracted boom should aim at the marble, not past it into the next
      // bend. Correct only off-screen framing, retaining normal anticipation.
      if (followCameraStyle !== "onboard" && (Math.abs(projectedRacer.x) > 0.65 || Math.abs(projectedRacer.y) > 0.65 || Math.abs(projectedRacer.z) > 1)) {
        state.followCameraTarget.copy(followFocus);
        state.followCamera.lookAt(state.followCameraTarget);
      }
      state.followCamera.updateMatrixWorld(true);
      projectedRacer.copy(state.racerPositions[followIndex]).project(state.followCamera);
      canvas.dataset.followInFrame = String(Math.abs(projectedRacer.x) <= 0.85 && Math.abs(projectedRacer.y) <= 0.85 && Math.abs(projectedRacer.z) <= 1);
      canvas.dataset.followDistance = state.followCamera.position.distanceTo(state.racerPositions[followIndex]).toFixed(2);
      state.followBeacon.quaternion.copy(state.followCamera.quaternion);
      state.racerRings.visible = false;
      state.racerShadows.visible = false;
      state.racerLocators.visible = false;
      // Names remain in the HUD: perspective sprites can fill the screen at close range.
      state.racerLabels.forEach((label) => { label.visible = false; });
      state.selectedRing.visible = followCameraStyle !== "onboard";
      state.selectedRing.position.copy(state.racerPositions[followIndex]).addScaledVector(trackPoint.up, -(followedRadius + 0.1));
      state.selectedRing.quaternion.setFromUnitVectors(Z_AXIS, trackPoint.up);
      state.selectedRing.scale.setScalar(0.88);
      state.followBeacon.visible = followCameraStyle !== "onboard";
      state.followBeacon.position.copy(state.racerPositions[followIndex]);
      state.followBeacon.position.y += followedRadius * 0.12;
      state.followBeacon.scale.setScalar(Math.max(0.7, followedRadius * 3.1));
      const beaconMaterial = state.followBeacon.material as THREE.MeshBasicMaterial;
      beaconMaterial.color.setHex(motion.recovering ? 0xff7a3d : 0x5ffff7);
      beaconMaterial.opacity = state.reducedMotion ? 0.72 : 0.6 + Math.sin(elapsedSeconds * 4.2) * 0.12;
      state.activeFollowRacerId = followIdentity;
      renderCamera = state.followCamera;
      const cameraStyleLabel = shot ? "broadcast-tv" : followCameraStyle === "onboard"
        ? "onboard-marble"
        : followCameraStyle === "trackside"
          ? "trackside-rail"
          : followCameraStyle === "aerial" ? "aerial-follow" : "cinematic-chase";
      if (canvas.dataset.cameraStyle !== cameraStyleLabel) canvas.dataset.cameraStyle = cameraStyleLabel;
      canvas.dataset.broadcastShot = shot?.label ?? "";
      canvas.dataset.cameraRecovery = motion.recovering ? "active" : "none";
      canvas.dataset.trackEvent = motion.activeTrackEvent ?? "none";
      const cameraMode = `marble-${followedRacer.participant.id}-${followCameraStyle}`;
      if (canvas.dataset.cameraMode !== cameraMode) canvas.dataset.cameraMode = cameraMode;
    } else {
      state.racerRings.visible = true;
      state.racerShadows.visible = true;
      state.racerLocators.visible = true;
      state.followBeacon.visible = false;
      if (phase !== "finished") state.selectedRing.visible = false;
      state.activeFollowRacerId = null;
      if (canvas.dataset.cameraStyle !== "overview") canvas.dataset.cameraStyle = "overview";
      canvas.dataset.broadcastShot = "";
      if (canvas.dataset.cameraMode !== "overview") canvas.dataset.cameraMode = "overview";
      canvas.dataset.cameraRecovery = "none";
      canvas.dataset.cameraOcclusionGuard = "clear";
      canvas.dataset.trackEvent = "none";
    }
    if (state.renderer.shadowMap.enabled && !state.shadowReady) state.renderer.shadowMap.needsUpdate = true;
    const showTrackLabels = renderCamera === state.camera;
    state.trackLabels.forEach((label) => { label.visible = showTrackLabels; });
    state.renderer.render(state.scene, renderCamera);
    if (renderAt < state.lastMetricsAt || renderAt - state.lastMetricsAt >= 500 || phase !== "racing") {
      canvas.dataset.renderCalls = String(state.renderer.info.render.calls);
      canvas.dataset.renderTriangles = String(state.renderer.info.render.triangles);
      state.lastMetricsAt = renderAt;
    }
    if (state.renderer.shadowMap.enabled && !state.shadowReady) {
      state.renderer.shadowMap.autoUpdate = false;
      state.shadowReady = true;
    }
  } catch (error) {
    if (state) releaseSceneState(canvas, state);
    throw error;
  }
};

export const disposeMarbleRace3D = (canvas: HTMLCanvasElement) => {
  const state = sceneStates.get(canvas);
  if (!state) return;
  releaseSceneState(canvas, state);
};
