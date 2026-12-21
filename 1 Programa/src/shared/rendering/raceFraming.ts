import { Box3, Vector3, type OrthographicCamera } from "three";

export function projectRaceBounds(camera: OrthographicCamera, points: Iterable<Vector3>) {
  camera.updateMatrixWorld();
  const bounds = new Box3();
  const projected = new Vector3();
  for (const point of points) bounds.expandByPoint(projected.copy(point).applyMatrix4(camera.matrixWorldInverse));
  return bounds;
}

export function fitRaceFrustum(camera: OrthographicCamera, bounds: Box3, aspect: number, margin = .1) {
  const size = bounds.getSize(new Vector3());
  const center = bounds.getCenter(new Vector3());
  const halfHeight = Math.max(size.y, size.x / aspect) * (.5 + margin);
  const halfWidth = halfHeight * aspect;
  camera.left = center.x - halfWidth;
  camera.right = center.x + halfWidth;
  camera.top = center.y + halfHeight;
  camera.bottom = center.y - halfHeight;
  camera.far = Math.max(camera.far, -bounds.min.z + 12);
  camera.updateProjectionMatrix();
}

/** Orient the whole-map view for the available space. Following cameras keep their own angle. */
export function raceOverviewFrame(camera: OrthographicCamera, target: Vector3, points: readonly Vector3[], margin: number) {
  const axis = new Vector3(0, 1, 0);
  const offset = camera.position.clone().sub(target);
  const views = Array.from({ length: 12 }, (_, index) => {
    const position = offset.clone().applyAxisAngle(axis, index * Math.PI / 6).add(target);
    camera.position.copy(position);
    camera.lookAt(target);
    const bounds = projectRaceBounds(camera, points);
    return { position, bounds, width: bounds.max.x - bounds.min.x, height: bounds.max.y - bounds.min.y };
  });
  return (aspect: number) => {
    const fit = (view: typeof views[number]) => Math.max(view.height, view.width / aspect);
    const chosen = views.reduce((best, view) => fit(view) < fit(best) ? view : best);
    camera.position.copy(chosen.position);
    camera.lookAt(target);
    fitRaceFrustum(camera, chosen.bounds, aspect, margin);
  };
}
