export const marbleFinishes = [
  { id: "swirl", label: "Vidrio con remolino", roughness: .20, metalness: .01, clearcoat: .9, reflection: 1.12 },
  { id: "agate", label: "Ágata veteada", roughness: .31, metalness: .02, clearcoat: .6, reflection: .86 },
  { id: "ceramic", label: "Cerámica moteada", roughness: .46, metalness: 0, clearcoat: .29, reflection: .74 },
  { id: "steel", label: "Acero pulido", roughness: .24, metalness: .72, clearcoat: .42, reflection: 1.23 },
] as const;

export type MarbleFinish = typeof marbleFinishes[number];

export function marbleFinish(number: number): MarbleFinish {
  return marbleFinishes[(number - 1) % marbleFinishes.length];
}
