import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createContactShadowTexture, createSurfaceTexture } from "../../shared/rendering/outdoorMaterials";
import type { Participant } from "../../core/types";
import type { KartPose } from "./kartEngine";
import type { KartTrack } from "./kartTrack";
import { kartCarTypes, type KartCarType } from "./kartCarTypes";

function carMaterials() {
  return {
    paint: new THREE.MeshPhysicalMaterial({ color: 0xfdf7f0, roughness: .28, metalness: .16, clearcoat: .68, clearcoatRoughness: .20 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x23404d, roughness: .21, metalness: .37 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x273031, roughness: .81 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xaaaeb0, roughness: .48, metalness: .64 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x202223, roughness: .93, bumpMap: createSurfaceTexture("asphalt", 3), bumpScale: .047 }),
    stripe: new THREE.MeshStandardMaterial({ color: 0xe5ded0, roughness: .42 }),
    headlight: new THREE.MeshStandardMaterial({ color: 0xcbe4e6, roughness: .32, emissive: 0x324549 }),
    taillight: new THREE.MeshStandardMaterial({ color: 0xb23529, roughness: .44, emissive: 0x491916 }),
  };
}

type CarSurface = keyof ReturnType<typeof carMaterials>;

function carGeometry(type: KartCarType) {
  const pieces = new Map<CarSurface, THREE.BufferGeometry[]>();
  const add = (surface: CarSurface, source: THREE.BufferGeometry, x: number, y: number, z: number) => {
    const geometry = source.index ? source.toNonIndexed() : source;
    if (geometry !== source) source.dispose();
    geometry.translate(x, y, z);
    const batch = pieces.get(surface);
    if (batch) batch.push(geometry);
    else pieces.set(surface, [geometry]);
  };
  const box = (surface: CarSurface, x: number, y: number, z: number, w: number, h: number, l: number, pitch = 0) =>
    add(surface, new THREE.BoxGeometry(w, h, l).rotateX(pitch), x, y, z);
  const oval = (surface: CarSurface, x: number, y: number, z: number, w: number, h: number, l: number) =>
    add(surface, new THREE.SphereGeometry(1, 14, 9).scale(w, h, l), x, y, z);
  const shell = (surface: CarSurface, outline: readonly (readonly [number, number])[], y: number, depth: number, bevel: number) => {
    const [first, ...rest] = outline;
    const shape = new THREE.Shape();
    shape.moveTo(first[0], -first[1]);
    rest.forEach(([x, z]) => shape.lineTo(x, -z));
    shape.closePath();
    add(surface, new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, steps: 1 })
      .rotateX(-Math.PI / 2), 0, y, 0);
  };
  box("trim", 0, .29, -.02, 1.60, .13, 2.28);
  const radius = type === "rally" ? .37 : .345;
  const wheelX = type === "formula" ? .91 : .83;
  const tread = [[.13, -.15], [.30, -.15], [radius, -.103], [radius, .103], [.30, .15], [.13, .15]];
  for (const side of [-1, 1]) for (const axle of [-.81, .83]) {
    add("tire", new THREE.LatheGeometry(tread.map(([r, x]) => new THREE.Vector2(r, x)), 18).rotateZ(Math.PI / 2), side * wheelX, radius, axle);
    add("metal", new THREE.CylinderGeometry(.184, .184, .046, 12).rotateZ(Math.PI / 2), side * (wheelX + .158), radius, axle);
    add("trim", new THREE.CylinderGeometry(.079, .079, .056, 8).rotateZ(Math.PI / 2), side * (wheelX + .177), radius, axle);
  }
  switch (type) {
    case "formula":
      shell("paint", [[-.55, -1.20], [.55, -1.20], [.56, -.18], [.26, 1.17], [-.26, 1.17], [-.56, -.18]], .40, .23, .12);
      oval("paint", 0, .60, .78, .31, .17, .58);
      oval("stripe", 0, .752, .88, .115, .021, .34);
      for (const side of [-1, 1]) {
        box("paint", side * .56, .35, 1.27, .77, .13, .33);
        box("paint", side * .94, .51, 1.27, .09, .32, .37);
        box("trim", side * .41, .86, -1.19, .11, .28, .17);
        box("paint", side * .75, 1.02, -1.21, .09, .27, .36);
        oval("paint", side * .55, .55, -.30, .28, .21, .65);
      }
      box("trim", 0, 1.01, -1.23, 1.50, .12, .38);
      oval("trim", 0, .68, -.18, .330, .19, .43);
      oval("paint", 0, 1.01, -.14, .224, .25, .229);
      oval("glass", 0, 1.013, .039, .207, .088, .093);
      box("taillight", 0, .51, -1.32, .19, .10, .04);
      break;
    case "gt":
      shell("paint", [[-.65, -1.27], [.65, -1.27], [.91, -1.02], [.90, .90], [.68, 1.23], [-.68, 1.23], [-.90, .90], [-.91, -1.02]], .42, .27, .105);
      oval("glass", 0, .74, -.17, .70, .47, .91);
      oval("paint", 0, 1.12, -.26, .58, .123, .55);
      box("trim", 0, .42, 1.30, 1.12, .16, .075);
      box("stripe", 0, .775, .87, .23, .035, .62);
      for (const side of [-1, 1]) {
        box("headlight", side * .56, .639, 1.22, .34, .12, .18, -.20);
        box("taillight", side * .59, .66, -1.322, .35, .087, .041);
        box("trim", side * .49, .89, -1.17, .08, .27, .14);
        oval("paint", side * .71, .63, .36, .22, .094, .12);
      }
      box("trim", 0, 1.035, -1.15, 1.79, .10, .34);
      break;
    case "rally":
      shell("paint", [[-.76, -1.17], [.76, -1.17], [.89, -.99], [.89, .98], [.73, 1.18], [-.73, 1.18], [-.89, .98], [-.89, -.99]], .45, .33, .086);
      shell("glass", [[-.67, -.96], [.67, -.96], [.67, .31], [-.67, .31]], .80, .31, .083);
      shell("paint", [[-.57, -.98], [.57, -.98], [.57, .21], [-.57, .21]], 1.15, .075, .065);
      box("trim", 0, .44, 1.28, 1.75, .15, .17);
      box("trim", 0, 1.22, -1.015, 1.55, .105, .33);
      box("stripe", 0, .86, .71, .37, .028, .75);
      for (const side of [-1, 1]) {
        box("trim", side * .62, .97, -.36, .086, .35, .11);
        box("headlight", side * .58, .72, 1.244, .32, .16, .084);
        oval("headlight", side * .29, .68, 1.285, .118, .12, .06);
        box("taillight", side * .69, .76, -1.23, .14, .25, .053);
        box("trim", side * .85, .30, -.98, .26, .34, .065);
      }
      break;
    case "prototype":
      shell("paint", [[-.73, -1.25], [.73, -1.25], [.94, -.86], [.90, .91], [.68, 1.17], [.30, 1.25], [0, 1.16], [-.30, 1.25], [-.68, 1.17], [-.90, .91], [-.94, -.86]], .36, .24, .11);
      oval("glass", 0, .68, .01, .446, .405, .69);
      oval("paint", 0, .969, -.18, .317, .126, .37);
      box("paint", 0, .945, -.84, .14, .30, .64);
      box("trim", 0, 1.05, -1.22, 1.85, .096, .30);
      box("stripe", 0, .71, .94, .156, .030, .44);
      for (const side of [-1, 1]) {
        oval("paint", side * .65, .62, .62, .29, .23, .64);
        oval("paint", side * .64, .61, -.73, .29, .21, .52);
        box("headlight", side * .65, .657, 1.145, .17, .101, .19, -.23);
        box("taillight", side * .62, .60, -1.301, .38, .052, .059);
      }
      break;
  }
  return Array.from(pieces, ([surface, geometries]) => {
    const geometry = mergeGeometries(geometries)!;
    geometries.forEach(piece => piece.dispose());
    return { surface, geometry };
  });
}

export function addKartField(scene: THREE.Scene, roster: readonly Participant[], cars: readonly KartCarType[]) {
  const materials = carMaterials();
  const slots: { index: number; meshes: THREE.InstancedMesh[] }[] = [];
  const moving = (geometry: THREE.BufferGeometry, surface: THREE.Material, count: number, castShadow = false) => {
    const mesh = new THREE.InstancedMesh(geometry, surface, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.castShadow = castShadow;
    scene.add(mesh);
    return mesh;
  };
  const batches = kartCarTypes.flatMap(({ id }) => {
    const drivers = roster.map((driver, index) => ({ driver, index })).filter(({ index }) => cars[index] === id);
    if (!drivers.length) return [];
    const meshes = carGeometry(id).map(({ geometry, surface }) => {
      const mesh = moving(geometry, materials[surface], drivers.length, roster.length < 49);
      mesh.name = `Kart-${id}-${surface}`;
      if (surface === "paint") drivers.forEach(({ driver }, index) => mesh.setColorAt(index, new THREE.Color(driver.color)));
      return mesh;
    });
    drivers.forEach(({ index }, slot) => { slots[index] = { index: slot, meshes }; });
    return meshes;
  });
  Object.values(materials).forEach(surface => {
    if (!batches.some(mesh => mesh.material === surface)) surface.dispose();
  });

  const shadows = moving(new THREE.PlaneGeometry(3.4, 3.9).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x17191e, alphaMap: createContactShadowTexture(),
      opacity: .57, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }), roster.length);
  const flames = moving(new THREE.ConeGeometry(.22, 1.10, 10).rotateX(-Math.PI / 2).translate(0, .43, -1.53),
    new THREE.MeshBasicMaterial({ color: 0xfabb5b }), roster.length);
  const shields = moving(new THREE.TorusGeometry(1.56, .018, 6, 38).rotateX(-Math.PI / 2).translate(0, .31, 0),
    new THREE.MeshBasicMaterial({ color: 0xa6dfd3, transparent: true, opacity: .53, depthWrite: false }), roster.length);
  const world = new THREE.Object3D();
  const ground = new THREE.Object3D();
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  return (track: KartTrack, poses: readonly KartPose[]) => {
    poses.forEach((pose, index) => {
      const point = track.at(pose.distance, pose.lane);
      world.position.set(point.x, point.y + pose.air + .032, point.z);
      world.rotation.set(0, Math.atan2(point.tx, point.tz) + pose.yaw, pose.roll - pose.sideSpeed * .009);
      world.updateMatrix();
      const slot = slots[index];
      for (const mesh of slot.meshes) mesh.setMatrixAt(slot.index, world.matrix);
      flames.setMatrixAt(index, pose.boost > 0 ? world.matrix : hidden);
      shields.setMatrixAt(index, pose.shield > 0 ? world.matrix : hidden);
      ground.position.set(point.x, point.y + .027, point.z);
      ground.rotation.y = world.rotation.y;
      ground.scale.setScalar(1 + Math.min(1.4, pose.air) * .16);
      ground.updateMatrix();
      shadows.setMatrixAt(index, ground.matrix);
    });
    for (const mesh of batches) mesh.instanceMatrix.needsUpdate = true;
    shadows.instanceMatrix.needsUpdate = flames.instanceMatrix.needsUpdate = shields.instanceMatrix.needsUpdate = true;
  };
}

export function drawKartModel(context: CanvasRenderingContext2D, type: KartCarType, color: string) {
  const rounded = (x: number, y: number, width: number, height: number, radius: number, fill: string) => {
    context.fillStyle = fill;
    context.beginPath(); context.roundRect(x, y, width, height, radius); context.fill();
  };
  for (const side of [-1, 1]) for (const axle of [-.8, .82]) {
    rounded(side * .82 - .23, axle - .35, .46, .70, .13, "#182021");
  }
  switch (type) {
    case "formula":
      rounded(-.45, -1.13, .90, 2.48, .38, color);
      rounded(-.92, 1.07, 1.84, .32, .08, color);
      rounded(-.83, -1.35, 1.66, .30, .07, "#17232b");
      rounded(-.35, -.55, .7, 1.0, .31, "#182b31");
      rounded(-.21, -.18, .42, .42, .21, "#eee7d2");
      break;
    case "gt":
      rounded(-.94, -1.24, 1.88, 2.52, .34, color);
      rounded(-.66, -.87, 1.32, 1.48, .42, "#172f3a");
      rounded(-.52, -.66, 1.04, .91, .31, color);
      rounded(-.89, -1.24, 1.78, .19, .07, "#152229");
      break;
    case "rally":
      rounded(-.94, -1.23, 1.88, 2.50, .20, color);
      rounded(-.68, -.93, 1.36, 1.43, .15, "#243e4c");
      rounded(-.57, -.83, 1.14, 1.0, .12, color);
      rounded(-.86, 1.11, 1.72, .22, .07, "#172329");
      break;
    case "prototype":
      rounded(-.96, -1.25, 1.92, 2.54, .38, color);
      rounded(-.44, -.72, .88, 1.48, .44, "#152b39");
      rounded(-.14, -.94, .28, .68, .08, color);
      rounded(-.95, -1.27, 1.90, .23, .08, "#17232b");
      break;
  }
  if (type !== "formula") for (const side of [-1, 1]) {
    rounded(side * .58 - .13, 1.07, .26, .17, .05, "#e7eeeb");
    rounded(side * .58 - .13, -1.22, .26, .11, .045, "#ff654f");
  }
}
