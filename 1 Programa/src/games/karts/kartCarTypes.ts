export const kartCarTypes = [
  { id: "formula", label: "Monoplaza" },
  { id: "gt", label: "Gran turismo" },
  { id: "rally", label: "Rally" },
  { id: "prototype", label: "Prototipo" },
] as const;

export type KartCarType = typeof kartCarTypes[number]["id"];

export function kartCarType(index: number) {
  return kartCarTypes[index % kartCarTypes.length];
}
