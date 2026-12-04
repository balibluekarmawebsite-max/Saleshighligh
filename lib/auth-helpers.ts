import type { UserRole } from "@prisma/client";

import { auth } from "@/auth";

export interface AppUser {
  id: string;
  email: string | null;
  name: string | null;
  role: UserRole;
  assignedProperties: string[];
  /** Per-user grant for the QR Codes module (ADMIN is always allowed anyway). */
  canManageQr: boolean;
  /** Per-user grant for the Marketing OS module (ADMIN is always allowed anyway). */
  canAccessMarketingOs: boolean;
  /** Marketing OS sub-sections this user may open; empty = all. ADMIN = all. */
  marketingOsSections: string[];
}

/**
 * The current user, or null. When AUTH_SECRET is unset (auth not yet
 * configured), returns a synthetic ADMIN so the app stays fully usable — role
 * enforcement switches on the moment auth is configured in production.
 */
export async function getCurrentUser(): Promise<AppUser | null> {
  if (!process.env.AUTH_SECRET) {
    return {
      id: "system",
      email: "system@local",
      name: "System",
      role: "ADMIN",
      assignedProperties: [],
      canManageQr: true,
      canAccessMarketingOs: true,
      marketingOsSections: [],
    };
  }
  const session = await auth();
  if (!session?.user) return null;
  return {
    id: session.user.id,
    email: session.user.email ?? null,
    name: session.user.name ?? null,
    role: session.user.role,
    assignedProperties: session.user.assignedProperties ?? [],
    canManageQr: session.user.canManageQr ?? false,
    canAccessMarketingOs: session.user.canAccessMarketingOs ?? false,
    marketingOsSections: session.user.marketingOsSections ?? [],
  };
}

export function hasRole(user: AppUser | null, roles: UserRole[]): boolean {
  return user != null && roles.includes(user.role);
}

export function isAdmin(user: AppUser | null): boolean {
  return user?.role === "ADMIN";
}

/** ADMIN may edit any property; EDITOR only its assigned ones; VIEWER none. */
export function canEditProperty(
  user: AppUser | null,
  propertyCode: string,
): boolean {
  if (!user) return false;
  if (user.role === "ADMIN") return true;
  if (user.role === "EDITOR")
    return user.assignedProperties.includes(propertyCode);
  return false;
}

type Guard = { user: AppUser } | { response: Response };

/** Route-handler guard: returns the user, or a 401/403 Response to return early. */
export async function requireRole(roles: UserRole[]): Promise<Guard> {
  const user = await getCurrentUser();
  if (!user)
    return {
      response: Response.json({ error: "Not signed in." }, { status: 401 }),
    };
  if (!roles.includes(user.role))
    return {
      response: Response.json(
        { error: "Insufficient permissions." },
        { status: 403 },
      ),
    };
  return { user };
}

/** Effective access to the QR Codes module: ADMIN always, else the per-user grant. */
export function canAccessQr(user: AppUser | null): boolean {
  return user != null && (user.role === "ADMIN" || user.canManageQr);
}

/** Route-handler guard for the QR module: returns the user, or a 401/403 Response. */
export async function requireQrAccess(): Promise<Guard> {
  const user = await getCurrentUser();
  if (!user)
    return {
      response: Response.json({ error: "Not signed in." }, { status: 401 }),
    };
  if (!canAccessQr(user))
    return {
      response: Response.json(
        { error: "No access to the QR module." },
        { status: 403 },
      ),
    };
  return { user };
}

/** Effective access to the Marketing OS module: ADMIN always, else the per-user grant. */
export function canAccessMarketingOs(user: AppUser | null): boolean {
  return user != null && (user.role === "ADMIN" || user.canAccessMarketingOs);
}

/** Effective access to a Marketing OS sub-section. Needs module access first;
 *  Home is always allowed; ADMIN and an empty section list both mean "all". */
export function canAccessMosSection(
  user: AppUser | null,
  key: string,
): boolean {
  if (!canAccessMarketingOs(user)) return false;
  if (key === "home") return true;
  if (user!.role === "ADMIN") return true;
  const secs = user!.marketingOsSections ?? [];
  return secs.length === 0 || secs.includes(key);
}

/** The sections list to restrict nav to (null = all), for the signed-in user. */
export function mosNavRestriction(user: AppUser | null): string[] | null {
  if (!user || user.role === "ADMIN") return null;
  const secs = user.marketingOsSections ?? [];
  return secs.length === 0 ? null : secs;
}

/** Route-handler guard for the Marketing OS module: returns the user, or a 401/403 Response. */
export async function requireMarketingOsAccess(): Promise<Guard> {
  const user = await getCurrentUser();
  if (!user)
    return {
      response: Response.json({ error: "Not signed in." }, { status: 401 }),
    };
  if (!canAccessMarketingOs(user))
    return {
      response: Response.json(
        { error: "No access to the Marketing OS module." },
        { status: 403 },
      ),
    };
  return { user };
}
