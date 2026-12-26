export function resolvePlanConflict<T extends { active: boolean; updatedAt: string }>(local: T, server?: T): T {
  if (!server) return { ...local, active: false };
  return Date.parse(local.updatedAt) > Date.parse(server.updatedAt)
    ? { ...local, active: server.active }
    : server;
}

/** Merge a fetch without overwriting local work or changes made while it was in flight. */
export function mergePlanRefresh<T extends { id: string }>(before: T[], local: T[], server: T[], unsaved: ReadonlySet<string>): T[] {
  const protectedIds = new Set(unsaved);
  for (const row of before) {
    if (local.find((item) => item.id === row.id) !== row) protectedIds.add(row.id);
  }
  for (const row of local) {
    if (!before.some((item) => item.id === row.id)) protectedIds.add(row.id);
  }
  return [...server.filter((row) => !protectedIds.has(row.id)), ...local.filter((row) => protectedIds.has(row.id))];
}
