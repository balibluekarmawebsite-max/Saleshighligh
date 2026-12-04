/**
 * Email notification for a Marketing OS project. Resolves the person in charge
 * (the project owner) to an email — either the owner field is already an email,
 * or it matches a User's name/email (the team you manage under Admin → Users) —
 * and sends them the project's current status via the app's SMTP mailer.
 */

import { isSmtpConfigured, sendMail } from "@/lib/daily/mailer";
import { prisma } from "@/lib/prisma";
import { priorityMeta, statusMeta } from "@/lib/marketing-os/projects";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The person-in-charge's email: an owner that is already an email, else a
 *  User whose name or email matches the owner. Null when none is found. */
export async function resolveOwnerEmail(
  owner: string | null,
): Promise<string | null> {
  const o = (owner ?? "").trim();
  if (!o) return null;
  if (EMAIL_RE.test(o)) return o;
  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { name: { equals: o, mode: "insensitive" } },
        { email: { equals: o, mode: "insensitive" } },
      ],
    },
    select: { email: true },
  });
  return user?.email ?? null;
}

function appBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ??
    process.env.APP_URL ??
    process.env.NEXTAUTH_URL ??
    process.env.AUTH_URL ??
    ""
  ).replace(/\/$/, "");
}

export interface NotifyResult {
  ok: boolean;
  message: string;
}

/** Email the project's owner its current status. */
export async function sendProjectNotification(
  projectId: string,
): Promise<NotifyResult> {
  if (!isSmtpConfigured()) {
    return {
      ok: false,
      message: "Email is not configured on the server (SMTP settings missing).",
    };
  }
  const p = await prisma.marketingProject.findUnique({
    where: { id: projectId },
  });
  if (!p) return { ok: false, message: "Project not found." };
  if (!p.owner?.trim())
    return {
      ok: false,
      message:
        "This project has no owner to notify — set the person in charge first.",
    };

  const to = await resolveOwnerEmail(p.owner);
  if (!to) {
    return {
      ok: false,
      message: `No email found for "${p.owner}". Add them under Admin → Users, or type their email as the owner.`,
    };
  }

  const due = p.due ? p.due.toISOString().slice(0, 10) : "—";
  const base = appBaseUrl();
  const link = base ? `${base}/marketing-os/projects` : "";
  const status = statusMeta(p.status).label;
  const priority = priorityMeta(p.priority).label;

  const rows: [string, string][] = [
    ["Status", status],
    ["Stage", p.stage],
    ["Priority", priority],
    ["Progress", `${p.progress}%`],
    ["Due", due],
    ["Unit", p.unit ?? "—"],
  ];

  const subject = `Project update — ${p.name}`;
  const text = [
    `Hi ${p.owner},`,
    ``,
    `You are the owner of this marketing project:`,
    ``,
    `${p.name}`,
    ...rows.map(([k, v]) => `  ${k}: ${v}`),
    p.notes ? `\nNotes: ${p.notes}` : ``,
    link ? `\nOpen the Project Database: ${link}` : ``,
  ]
    .filter((l) => l !== undefined)
    .join("\n");

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;color:#0f172a;max-width:560px">
    <p>Hi ${escapeHtml(p.owner)},</p>
    <p>You are the owner of this marketing project:</p>
    <h2 style="margin:0 0 8px;color:#0F4C5C">${escapeHtml(p.name)}</h2>
    <table style="border-collapse:collapse;font-size:14px">
      ${rows
        .map(
          ([k, v]) =>
            `<tr><td style="padding:3px 16px 3px 0;color:#64748b">${k}</td><td style="padding:3px 0;font-weight:600">${escapeHtml(v)}</td></tr>`,
        )
        .join("")}
    </table>
    ${p.notes ? `<p style="margin-top:12px"><span style="color:#64748b">Notes:</span> ${escapeHtml(p.notes)}</p>` : ""}
    ${link ? `<p style="margin-top:16px"><a href="${link}" style="background:#C9A227;color:#0F4C5C;text-decoration:none;padding:8px 14px;border-radius:6px;font-weight:600">Open the Project Database</a></p>` : ""}
  </div>`;

  try {
    await sendMail({ to: [to], subject, html, text });
  } catch (e) {
    return {
      ok: false,
      message:
        e instanceof Error
          ? `Could not send: ${e.message}`
          : "Could not send the email.",
    };
  }
  return { ok: true, message: `Notification sent to ${to}.` };
}

function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
}
