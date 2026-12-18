import type { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";

import { requireRole } from "@/lib/auth-helpers";
import { logAudit } from "@/lib/audit";
import { MOS_SECTION_KEYS } from "@/lib/nav";
import { normalizeE164 } from "@/lib/notify/whatsapp";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ROLES: UserRole[] = ["ADMIN", "EDITOR", "VIEWER"];

const WHATSAPP_ERROR =
  "Enter the WhatsApp number in international format, e.g. +6281234567890.";

/** Keep only valid, de-duplicated Marketing OS section keys. */
function cleanSections(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [
    ...new Set(v.map(String).filter((s) => MOS_SECTION_KEYS.includes(s))),
  ];
}

/**
 * Parse a WhatsApp number from the request. A non-string or empty value clears
 * it (null); a non-empty value must normalize to E.164 or the request is
 * rejected. Returns { ok:false } on an invalid number.
 */
function parseWhatsApp(
  v: unknown,
): { ok: true; value: string | null } | { ok: false } {
  if (typeof v !== "string" || !v.trim()) return { ok: true, value: null };
  const n = normalizeE164(v);
  return n ? { ok: true, value: n } : { ok: false };
}

/** GET — list users (ADMIN). */
export async function GET() {
  const guard = await requireRole(["ADMIN"]);
  if ("response" in guard) return guard.response;
  const users = await prisma.user.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      whatsapp: true,
      role: true,
      assignedProperties: true,
      canManageQr: true,
      canAccessMarketingOs: true,
      canDeleteProjects: true,
      marketingOsSections: true,
      createdAt: true,
    },
  });
  return Response.json({ users });
}

/** POST — create a user with an email + password (ADMIN). */
export async function POST(req: NextRequest) {
  const guard = await requireRole(["ADMIN"]);
  if ("response" in guard) return guard.response;

  const body = (await req.json().catch(() => ({}))) as {
    email?: string;
    name?: string;
    password?: string;
    whatsapp?: string;
    role?: string;
    assignedProperties?: string[];
    canManageQr?: boolean;
    canAccessMarketingOs?: boolean;
    canDeleteProjects?: boolean;
    marketingOsSections?: unknown;
  };
  const email = (body.email ?? "").toLowerCase().trim();
  const password = body.password ?? "";
  const role = (
    ROLES.includes(body.role as UserRole) ? body.role : "VIEWER"
  ) as UserRole;
  const assignedProperties = Array.isArray(body.assignedProperties)
    ? body.assignedProperties.map((s) => String(s).toUpperCase())
    : [];
  if (!email || password.length < 8) {
    return Response.json(
      {
        error:
          "A valid email and a password of at least 8 characters are required.",
      },
      { status: 400 },
    );
  }
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing)
    return Response.json(
      { error: "A user with that email already exists." },
      { status: 409 },
    );

  const wa = parseWhatsApp(body.whatsapp);
  if (!wa.ok) return Response.json({ error: WHATSAPP_ERROR }, { status: 400 });

  const passwordHash = await bcrypt.hash(password, 10);
  const canManageQr = body.canManageQr === true;
  const canAccessMarketingOs = body.canAccessMarketingOs === true;
  const canDeleteProjects = body.canDeleteProjects === true;
  const marketingOsSections = canAccessMarketingOs
    ? cleanSections(body.marketingOsSections)
    : [];
  const user = await prisma.user.create({
    data: {
      email,
      name: body.name ?? null,
      whatsapp: wa.value,
      passwordHash,
      role,
      assignedProperties,
      canManageQr,
      canAccessMarketingOs,
      canDeleteProjects,
      marketingOsSections,
    },
    select: { id: true, email: true, role: true },
  });
  await logAudit("user.create", email, {
    role,
    assignedProperties,
    canManageQr,
    canAccessMarketingOs,
    canDeleteProjects,
    marketingOsSections,
    whatsapp: Boolean(wa.value),
  });
  return Response.json({ ok: true, user });
}

/** PATCH — update a user's role / assigned properties, or reset password (ADMIN). */
export async function PATCH(req: NextRequest) {
  const guard = await requireRole(["ADMIN"]);
  if ("response" in guard) return guard.response;

  const body = (await req.json().catch(() => ({}))) as {
    id?: string;
    role?: string;
    assignedProperties?: string[];
    password?: string;
    whatsapp?: string;
    canManageQr?: boolean;
    canAccessMarketingOs?: boolean;
    canDeleteProjects?: boolean;
    marketingOsSections?: unknown;
  };
  if (!body.id)
    return Response.json({ error: "id is required." }, { status: 400 });

  const data: {
    role?: UserRole;
    assignedProperties?: string[];
    passwordHash?: string;
    whatsapp?: string | null;
    canManageQr?: boolean;
    canAccessMarketingOs?: boolean;
    canDeleteProjects?: boolean;
    marketingOsSections?: string[];
  } = {};
  if (body.role && ROLES.includes(body.role as UserRole))
    data.role = body.role as UserRole;
  if (Array.isArray(body.assignedProperties))
    data.assignedProperties = body.assignedProperties.map((s) =>
      String(s).toUpperCase(),
    );
  if (typeof body.password === "string" && body.password.length >= 8)
    data.passwordHash = await bcrypt.hash(body.password, 10);
  if (body.whatsapp !== undefined) {
    const wa = parseWhatsApp(body.whatsapp);
    if (!wa.ok) return Response.json({ error: WHATSAPP_ERROR }, { status: 400 });
    data.whatsapp = wa.value;
  }
  if (typeof body.canManageQr === "boolean")
    data.canManageQr = body.canManageQr;
  if (typeof body.canAccessMarketingOs === "boolean")
    data.canAccessMarketingOs = body.canAccessMarketingOs;
  if (typeof body.canDeleteProjects === "boolean")
    data.canDeleteProjects = body.canDeleteProjects;
  if (body.marketingOsSections !== undefined)
    data.marketingOsSections = cleanSections(body.marketingOsSections);
  // Dropping Marketing OS access clears the section list.
  if (body.canAccessMarketingOs === false) data.marketingOsSections = [];

  const user = await prisma.user.update({
    where: { id: body.id },
    data,
    select: {
      id: true,
      email: true,
      whatsapp: true,
      role: true,
      assignedProperties: true,
      canManageQr: true,
      canAccessMarketingOs: true,
      canDeleteProjects: true,
      marketingOsSections: true,
    },
  });
  await logAudit("user.update", user.email ?? user.id, {
    role: user.role,
    assignedProperties: user.assignedProperties,
    canManageQr: user.canManageQr,
    canAccessMarketingOs: user.canAccessMarketingOs,
    canDeleteProjects: user.canDeleteProjects,
  });
  return Response.json({ ok: true, user });
}
