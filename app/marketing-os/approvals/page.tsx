import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, BadgeCheck } from "lucide-react";

import { ApprovalCenter } from "@/components/marketing-os/approval-center";
import {
  canAccessMosSection,
  getCurrentUser,
  isAdmin,
} from "@/lib/auth-helpers";
import { listApprovals } from "@/lib/marketing-os/approvals-data";

export const dynamic = "force-dynamic";

/**
 * Approval Center — the live sign-off queue. Anyone with Marketing OS access can
 * submit a creative / budget / copy / vendor request; only an ADMIN records the
 * decision (approve / request changes / reject) with an audit trail. Backed by
 * the approval_requests table; its own route (not the sample [view]).
 */
export default async function ApprovalsPage() {
  const me = await getCurrentUser();
  if (!canAccessMosSection(me, "approvals")) redirect("/marketing-os");

  const items = await listApprovals();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link
          href="/marketing-os"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Marketing Project Board
        </Link>
        <h2 className="mt-2 flex items-center gap-2 text-2xl font-semibold tracking-tight text-foreground">
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-brand-teal/10 text-brand-teal">
            <BadgeCheck className="h-5 w-5" />
          </span>
          Approval Center
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Creative, budget, copy and vendor sign-offs. Submit a request for
          approval; an admin approves, requests changes, or rejects it.
        </p>
      </div>

      <ApprovalCenter initial={{ items, canDecide: isAdmin(me) }} />
    </div>
  );
}
