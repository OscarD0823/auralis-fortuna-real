export type RaceView = "overview" | "follow" | "broadcast";
export const raceLapCounts = [1, 2, 3, 4] as const;
export type RaceLaps = typeof raceLapCounts[number];

const shots = [
  { label: "Cámara de pista", side: 1, height: .34, span: .56, zoom: 1.65 },
  { label: "Plano aéreo", side: -.6, height: 1.38, span: .15, zoom: 1.15 },
  { label: "Teleobjetivo", side: -.47, height: .29, span: 1.12, zoom: 1.84 },
  { label: "Plano general", side: 1.05, height: .81, span: .27, zoom: 1.24 },
] as const;

export function broadcastShot(elapsed: number, reducedMotion = false) {
  const cut = Math.floor(Math.max(0, elapsed) / (reducedMotion ? 8_000 : 5_400));
  return { cut, ...shots[cut % shots.length] };
}

export function slipstreamStrength(gap: number, lateral: number, min: number, max: number, width: number) {
  if (gap <= min || gap >= max || Math.abs(lateral) >= width) return 0;
  const range = (gap - min) / (max - min);
  return Math.min(1, range * 5, (1 - range) * 2.8) * (1 - (lateral / width) ** 2);
}
