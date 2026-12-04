import { WebGLRenderer } from "three";

export function createRaceRenderer(canvas: HTMLCanvasElement, antialias: boolean) {
  const context = canvas.getContext("webgl2", { antialias, alpha: false, powerPreference: "high-performance" });
  if (!context) throw new Error("WebGL no está disponible para la carrera.");
  // A reused canvas can retain the unpack flags from the previous texture upload.
  context.pixelStorei(context.UNPACK_FLIP_Y_WEBGL, 0);
  context.pixelStorei(context.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
  return new WebGLRenderer({ canvas, context });
}
