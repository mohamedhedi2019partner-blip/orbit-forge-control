const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type OwnerAccessStatus = "allowed" | "forbidden" | "not_configured";

export function getOwnerAccessStatus(
  userId: string,
  allowedUserId: string | undefined,
): OwnerAccessStatus {
  const ownerId = allowedUserId?.trim();
  if (!ownerId || !UUID_PATTERN.test(ownerId)) return "not_configured";
  return userId.toLowerCase() === ownerId.toLowerCase() ? "allowed" : "forbidden";
}
