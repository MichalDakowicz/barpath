export function resolvePlanConflict<T extends { active: boolean; updatedAt: string }>(local: T, server?: T): T {
  if (!server) return { ...local, active: false };
  return Date.parse(local.updatedAt) > Date.parse(server.updatedAt)
    ? { ...local, active: server.active }
    : server;
}
