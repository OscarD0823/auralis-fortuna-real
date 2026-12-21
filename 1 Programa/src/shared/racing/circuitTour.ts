export function nextCircuitInTour<T extends string>(
  catalog: readonly T[],
  visited: ReadonlySet<T>,
  current: string,
  random = Math.random,
): { id: T; variant: boolean } | undefined {
  const remaining = catalog.filter(id => !visited.has(id));
  const variant = remaining.length === 0;
  const otherLayouts = variant ? catalog.filter(id => id !== current) : remaining;
  const candidates = otherLayouts.length ? otherLayouts : catalog;
  if (candidates.length === 0) return undefined;
  return { id: candidates[Math.floor(random() * candidates.length)], variant };
}
