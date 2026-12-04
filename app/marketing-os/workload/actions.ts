"use server";

import { revalidatePath } from "next/cache";

import { logAudit } from "@/lib/audit";
import { canAccessMosSection, getCurrentUser } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { todayYmd } from "@/lib/marketing-os/calendar";
import type { LoadAtom, TeamMemberInput } from "@/lib/marketing-os/workload";
import {
  listTeamMembers,
  listWorkloadAtoms,
} from "@/lib/marketing-os/workload-data";

async function requireAccess(): Promise<boolean> {
  return canAccessMosSection(await getCurrentUser(), "workload");
}

export interface WorkloadResult {
  ok: boolean;
  error?: string;
  atoms?: LoadAtom[];
  members?: TeamMemberInput[];
  today?: string;
}

/** Load all workload atoms + the saved roster + today. */
export async function listWorkloadAction(): Promise<WorkloadResult> {
  if (!(await requireAccess()))
    return { ok: false, error: "No access to Team Workload." };
  const [atoms, members] = await Promise.all([
    listWorkloadAtoms(),
    listTeamMembers(),
  ]);
  return { ok: true, atoms, members, today: todayYmd() };
}

export interface MembersResult {
  ok: boolean;
  error?: string;
  members?: TeamMemberInput[];
}

/** Create / update a roster entry (role, capacity, active) keyed by name. */
export async function setTeamMemberAction(input: {
  name: string;
  role?: string | null;
  capacity?: number;
  active?: boolean;
}): Promise<MembersResult> {
  if (!(await requireAccess()))
    return { ok: false, error: "No access to Team Workload." };
  const name = input.name?.trim();
  if (!name) return { ok: false, error: "Missing person name." };

  const role =
    input.role === undefined ? undefined : (input.role?.trim() ?? null) || null;
  const capacity =
    input.capacity === undefined
      ? undefined
      : Math.max(1, Math.min(999, Math.round(input.capacity)));

  await prisma.teamMember.upsert({
    where: { name },
    create: {
      name,
      role: role ?? null,
      capacity: capacity ?? 12,
      active: input.active ?? true,
    },
    update: {
      ...(role !== undefined ? { role } : {}),
      ...(capacity !== undefined ? { capacity } : {}),
      ...(input.active !== undefined ? { active: input.active } : {}),
    },
  });
  await logAudit("mos_team_member", name, {
    role,
    capacity,
    active: input.active,
  }).catch(() => {});
  revalidatePath("/marketing-os/workload");
  return { ok: true, members: await listTeamMembers() };
}
