type CorridorPoint = {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  width: number;
};

/** Limit the full strip, including its shoulders, before either edge folds over a corner. */
export function taperCircuitEdges(points: readonly CorridorPoint[], envelope: number, bridgeClearance: number) {
  const widths = points.map(point => point.width);
  const stepLengths = points.map((point, index) => {
    const other = points[(index + 1) % points.length];
    const dx = other.x - point.x;
    const dz = other.z - point.z;
    const distance = Math.hypot(dx, dz);
    const shear = Math.abs(point.nx * dx + point.nz * dz) + Math.abs(other.nx * dx + other.nz * dz);
    const tx = -point.nz - other.nz, tz = point.nx + other.nx;
    const bendShear = Math.abs(point.nx * tx + point.nz * tz) + Math.abs(other.nx * tx + other.nz * tz);
    const chordLimit = shear > 0 && distance > 0 ? distance * distance / shear : Infinity;
    const bendLimit = bendShear > 0 ? Math.abs(dx * tx + dz * tz) / bendShear : Infinity;
    const clearance = .84 * Math.min(chordLimit, bendLimit) / envelope;
    const next = (index + 1) % points.length;
    if (clearance > 0) {
      widths[index] = Math.min(widths[index], clearance);
      widths[next] = Math.min(widths[next], clearance);
    }
    return distance;
  });

  const maximumWidth = Math.max(...points.map(point => point.width)) * envelope;
  const cellSize = maximumWidth * 2;
  const lapLength = stepLengths.reduce((total, step) => total + step, 0);
  const neighbours = Math.min(Math.floor(points.length / 4), Math.ceil(2.8 * maximumWidth * points.length / lapLength));
  const bins = new Map<string, number[]>();
  const cellAt = (coordinate: number) => Math.floor(coordinate / cellSize);
  for (const [index, point] of points.entries()) {
    const x = cellAt(point.x), z = cellAt(point.z);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      for (const other of bins.get(`${x + dx}:${z + dz}`) ?? []) {
        if (Math.min(index - other, points.length - index + other) <= neighbours) continue;
        const sample = points[other];
        if (Math.abs(point.y - sample.y) > bridgeClearance) continue;
        const separation = Math.hypot(point.x - sample.x, point.z - sample.z);
        const clearance = separation * .46 / envelope;
        if (clearance > 0) {
          widths[index] = Math.min(widths[index], clearance);
          widths[other] = Math.min(widths[other], clearance);
        }
      }
    }
    const key = `${x}:${z}`;
    const cell = bins.get(key);
    if (cell) cell.push(index);
    else bins.set(key, [index]);
  }

  // Taper into the next turn instead of jumping between narrow and wide sections.
  for (const direction of [1, -1]) {
    for (let step = 0; step < points.length * 2; step++) {
      const from = direction === 1 ? step % points.length : points.length - 1 - step % points.length;
      const to = (from + direction + points.length) % points.length;
      const distance = stepLengths[direction === 1 ? from : to];
      widths[to] = Math.min(widths[to], widths[from] + distance * .24);
    }
  }
  return widths;
}
