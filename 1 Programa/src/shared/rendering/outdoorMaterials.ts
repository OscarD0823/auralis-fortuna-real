import * as THREE from "three";

const fract = (number: number) => number - Math.floor(number);
export const sceneryNoise = (x: number, z: number, salt = 0) => fract(Math.sin(x * 127.1 + z * 311.7 + salt * 73.9) * 43758.5453);

function tileNoise(x: number, y: number, scale: number, salt: number) {
  const px = x * scale;
  const py = y * scale;
  const i = Math.floor(px);
  const j = Math.floor(py);
  const sx = THREE.MathUtils.smoothstep(px - i, 0, 1);
  const sy = THREE.MathUtils.smoothstep(py - j, 0, 1);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(sceneryNoise(i, j, salt), sceneryNoise((i + 1) % scale, j, salt), sx),
    THREE.MathUtils.lerp(sceneryNoise(i, (j + 1) % scale, salt), sceneryNoise((i + 1) % scale, (j + 1) % scale, salt), sx), sy,
  );
}

const surfaces = {
  asphalt: { base: 171, clouds: 34, grain: 47, grit: 27 },
  soil: { base: 194, clouds: 45, grain: 38, grit: 21 },
  gravel: { base: 192, clouds: 26, grain: 64, grit: 33 },
  concrete: { base: 204, clouds: 27, grain: 33, grit: 25 },
  steel: { base: 208, clouds: 21, grain: 22, grit: 17 },
} as const;

export function createSurfaceTexture(surface: keyof typeof surfaces, repeats = 1) {
  const style = surfaces[surface];
  const size = 192;
  const pixels = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
    const x = column / size;
    const y = row / size;
    const speck = sceneryNoise(column, row, 8);
    const fleck = speck > .91 ? style.grit : speck < .06 ? -style.grit * 1.4 : 0;
    const brush = surface === "steel" ? (tileNoise(x, y, 16, 17) + Math.sin(x * Math.PI * 2 * 31) * .31) * 13 : 0;
    const value = THREE.MathUtils.clamp(style.base + (tileNoise(x, y, 5, 4) - .5) * style.clouds
      + (tileNoise(x, y, 38, 6) - .5) * style.grain + (speck - .5) * 18 + fleck + brush, 0, 255);
    const offset = (row * size + column) * 4;
    pixels.set([value, value, value, 255], offset);
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.repeat.set(repeats, repeats);
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function createWaterNormalTexture() {
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  const waves = [[4, 5, .17], [1, 13, .095], [9, -3, .085], [15, 7, .044], [23, -6, .022]] as const;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let dx = 0;
    let dy = 0;
    for (const [kx, ky, amplitude] of waves) {
      const slope = Math.cos((kx * x + ky * y) / size * Math.PI * 2 + kx * .87) * amplitude;
      dx += slope * kx / 5;
      dy += slope * ky / 5;
    }
    const length = Math.hypot(dx, dy, 1);
    pixels.set([(1 - dx / length) * 127.5, (1 - dy / length) * 127.5, (1 + 1 / length) * 127.5, 255], (y * size + x) * 4);
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export function createContactShadowTexture() {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
    const distance = Math.hypot(2 * (column + .5) / size - 1, 2 * (row + .5) / size - 1);
    const opacity = 1 - THREE.MathUtils.smoothstep(distance, .22, .99);
    const offset = (row * size + column) * 4;
    pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = Math.round(opacity * opacity * 255);
    pixels[offset + 3] = 255;
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export function createFeatherTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = "#bfbfbf";
    context.fillRect(0, 0, size, size);
    for (let row = -1; row <= 8; row++) for (let column = -1; column <= 8; column++) {
      const x = column * 16 + (row % 2) * 8;
      const y = row * 16 + sceneryNoise(column, row, 42) * 3;
      const shade = 177 + Math.round(sceneryNoise(column, row, 43) * 31);
      context.fillStyle = `rgb(${shade} ${shade} ${shade})`;
      context.beginPath();
      context.moveTo(x - 8, y - 8);
      context.quadraticCurveTo(x - 7, y + 6, x, y + 11);
      context.quadraticCurveTo(x + 7, y + 6, x + 8, y - 8);
      context.fill();
      context.lineWidth = .75;
      context.strokeStyle = "#dddddd";
      context.beginPath();
      context.moveTo(x, y - 5);
      context.quadraticCurveTo(x - 1, y + 3, x, y + 8);
      context.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}

export function createConiferTier() {
  const profile = [[0, -.66], [.82, -.66], [1, -.52], [.73, -.44], [.82, -.35], [.52, -.11],
    [.58, -.02], [.31, .34], [.35, .38], [.14, .62], [0, .79]];
  const geometry = new THREE.LatheGeometry(profile.map(([radius, height]) => new THREE.Vector2(radius, height)), 12);
  const position = geometry.attributes.position;
  for (let index = 0; index < position.count; index++) {
    const x = position.getX(index), y = position.getY(index), z = position.getZ(index);
    const angle = Math.atan2(z, x);
    const crown = 1 + .18 * Math.sin(angle * 5 + y * 3.7) + .12 * Math.cos(angle * 3 - y * 5.6);
    position.setXYZ(index, x * crown, y + Math.hypot(x, z) * .12 * Math.sin(angle * 4 + y), z * crown);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function outdoorReflection(renderer: THREE.WebGLRenderer, light: THREE.Vector3) {
  const width = 128;
  const height = 64;
  const data = new Float32Array(width * height * 4);
  const sun = light.clone().normalize();
  const horizon = new THREE.Color(0xc4d2d0);
  const zenith = new THREE.Color(0x789fc2);
  const ground = new THREE.Color(0x757467);
  for (let row = 0; row < height; row++) {
    const angle = (row + .5) * Math.PI / height;
    const y = -Math.cos(angle);
    const radius = Math.sin(angle);
    for (let column = 0; column < width; column++) {
      const azimuth = (column + .5) * Math.PI * 2 / width - Math.PI;
      const dot = sun.x * Math.cos(azimuth) * radius + sun.z * Math.sin(azimuth) * radius + sun.y * y;
      const glare = Math.max(0, dot) ** 150 * 8.5;
      const sky = y >= 0 ? horizon.clone().lerp(zenith, y ** .62) : horizon.clone().lerp(ground, Math.min(1, -y * 3));
      data.set([sky.r * .9 + glare, sky.g * .9 + glare * .87, sky.b * .9 + glare * .66, 1], (row * width + column) * 4);
    }
  }
  const source = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  source.mapping = THREE.EquirectangularReflectionMapping;
  source.colorSpace = THREE.LinearSRGBColorSpace;
  source.needsUpdate = true;
  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromEquirectangular(source);
  generator.dispose();
  source.dispose();
  return target;
}
