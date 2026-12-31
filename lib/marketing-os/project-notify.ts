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

export interface NewProjectEmailResult {
  ok: boolean;
  sent: number;
  message: string;
}

/**
 * Email the assigned team that they've been put on a new project. Sends one
 * branded message per assignee (personal greeting), with the full project
 * details. Recipients are User ids (from the Marketing OS roster).
 */
export async function sendNewProjectEmail(
  projectId: string,
  recipientUserIds: string[],
): Promise<NewProjectEmailResult> {
  const ids = Array.from(new Set(recipientUserIds.filter(Boolean)));
  if (ids.length === 0)
    return { ok: true, sent: 0, message: "No assignees to notify." };
  if (!isSmtpConfigured())
    return {
      ok: false,
      sent: 0,
      message: "Email is not configured on the server (SMTP settings missing).",
    };

  const p = await prisma.marketingProject.findUnique({
    where: { id: projectId },
  });
  if (!p) return { ok: false, sent: 0, message: "Project not found." };

  const users = (
    await prisma.user.findMany({
      where: { id: { in: ids }, email: { not: null } },
      select: { id: true, name: true, email: true },
    })
  ).filter((u): u is { id: string; name: string | null; email: string } =>
    Boolean(u.email),
  );
  if (users.length === 0)
    return { ok: false, sent: 0, message: "No assignee emails found." };

  const assignees = users.map((u) => u.name?.trim() || u.email);
  const due = p.due ? p.due.toISOString().slice(0, 10) : "—";
  const base = appBaseUrl();
  const link = base ? `${base}/marketing-os/projects` : "";
  const rows: [string, string][] = [
    ["Owner / in charge", p.owner ?? "—"],
    ["Unit", p.unit ?? "—"],
    ["Priority", priorityMeta(p.priority).label],
    ["Status", statusMeta(p.status).label],
    ["Stage", p.stage],
    ["Due date", due],
    ["Assigned team", assignees.join(", ")],
  ];
  const subject = `New project assigned — ${p.name}`;

  const detailRowsHtml = rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 16px 6px 0;color:#64748b;white-space:nowrap">${k}</td><td style="padding:6px 0;font-weight:600;color:#0f172a">${escapeHtml(v)}</td></tr>`,
    )
    .join("");

  let sent = 0;
  for (const u of users) {
    const greet = u.name?.trim() || "there";
    const text = [
      `Hi ${greet},`,
      ``,
      `You've been assigned to a new marketing project:`,
      ``,
      `${p.name}`,
      ...rows.map(([k, v]) => `  ${k}: ${v}`),
      p.notes ? `\nNotes: ${p.notes}` : ``,
      link ? `\nOpen the Project Database: ${link}` : ``,
    ]
      .filter((l) => l !== "")
      .join("\n");

    const html = `
  <div style="background:#f1f5f9;padding:24px;font-family:Arial,Helvetica,sans-serif">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0">
      <div style="background:#0F4C5C;padding:20px 28px">
        <p style="margin:0;color:#ffffff;font-size:13px;letter-spacing:.08em;text-transform:uppercase">Blue Karma · Marketing OS</p>
        <p style="margin:4px 0 0;color:#C9A227;font-size:18px;font-weight:700">New project assigned</p>
      </div>
      <div style="padding:24px 28px">
        <p style="margin:0 0 12px;color:#0f172a">Hi ${escapeHtml(greet)}, you've been added to this project:</p>
        <h2 style="margin:0 0 16px;color:#0F4C5C;font-size:20px">${escapeHtml(p.name)}</h2>
        <table style="border-collapse:collapse;font-size:14px;width:100%">${detailRowsHtml}</table>
        ${
          p.notes
            ? `<div style="margin-top:16px;padding:12px 14px;background:#f8fafc;border-left:3px solid #C9A227;border-radius:4px"><span style="color:#64748b;font-size:13px">Notes</span><br/><span style="color:#0f172a">${escapeHtml(p.notes)}</span></div>`
            : ""
        }
        ${
          link
            ? `<p style="margin:24px 0 0"><a href="${link}" style="background:#C9A227;color:#0F4C5C;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:700;display:inline-block">Open the Project Database</a></p>`
            : ""
        }
      </div>
      <div style="padding:14px 28px;background:#f8fafc;border-top:1px solid #e2e8f0">
        <p style="margin:0;color:#94a3b8;font-size:12px">You're receiving this because you were assigned to this project in Marketing OS.</p>
      </div>
    </div>
  </div>`;

    try {
      await sendMail({ to: [u.email], subject, html, text });
      sent++;
    } catch {
      // Keep going; report the partial count.
    }
  }

  return {
    ok: sent > 0,
    sent,
    message:
      sent > 0
        ? `Notified ${sent} assignee${sent === 1 ? "" : "s"}.`
        : "Could not send the assignment emails.",
  };
}

export interface CommentEmailResult {
  ok: boolean;
  sent: number;
  message: string;
  projectId: string | null;
}

/**
 * Email the project's owner + assigned team that a new conversation message was
 * posted. The author is excluded (pass their email in `excludeEmail`). Sends a
 * single branded message to all recipients and is best-effort — the caller never
 * blocks the post on it. Any attachments on the message are listed with links.
 */
export async function sendNewCommentEmail(
  commentId: string,
  opts: { excludeEmail?: string | null } = {},
): Promise<CommentEmailResult> {
  if (!isSmtpConfigured())
    return {
      ok: false,
      sent: 0,
      message: "Email is not configured on the server (SMTP settings missing).",
      projectId: null,
    };

  const c = await prisma.projectComment.findUnique({
    where: { id: commentId },
    include: {
      attachments: { orderBy: { createdAt: "asc" } },
      project: {
        select: { id: true, name: true, owner: true, assigneeIds: true },
      },
    },
  });
  if (!c)
    return { ok: false, sent: 0, message: "Message not found.", projectId: null };
  const p = c.project;

  // Recipients = owner's email + each assignee's email, de-duplicated
  // case-insensitively, with the author removed.
  const byLower = new Map<string, string>();
  const add = (e: string | null | undefined) => {
    const v = (e ?? "").trim();
    if (v) byLower.set(v.toLowerCase(), v);
  };
  add(await resolveOwnerEmail(p.owner));
  if (p.assigneeIds.length > 0) {
    const users = await prisma.user.findMany({
      where: { id: { in: p.assigneeIds }, email: { not: null } },
      select: { email: true },
    });
    for (const u of users) add(u.email);
  }
  const ex = (opts.excludeEmail ?? "").trim().toLowerCase();
  if (ex) byLower.delete(ex);
  const recipients = [...byLower.values()];
  if (recipients.length === 0)
    return {
      ok: true,
      sent: 0,
      message: "No owner or assignee emails to notify.",
      projectId: p.id,
    };

  const base = appBaseUrl();
  const link = base ? `${base}/marketing-os/projects` : "";
  const body = c.body.trim();
  const when = c.createdAt.toISOString().slice(0, 16).replace("T", " ");
  const atts = c.attachments;
  const placeholder = "(no text — see attachments)";

  const text = [
    `${c.author} posted a new message on "${p.name}":`,
    ``,
    body || placeholder,
    ...(atts.length > 0
      ? ["", "Attachments:", ...atts.map((a) => `  • ${a.name} — ${a.url}`)]
      : []),
    link ? `\nOpen the conversation: ${link}` : ``,
  ]
    .filter((l) => l !== "")
    .join("\n");

  const attHtml =
    atts.length > 0
      ? `<div style="margin-top:14px"><span style="color:#64748b;font-size:13px">Attachments</span><ul style="margin:6px 0 0;padding-left:18px">${atts
          .map(
            (a) =>
              `<li style="margin:2px 0"><a href="${escapeHtml(a.url)}" style="color:#0F4C5C">${escapeHtml(a.name)}</a></li>`,
          )
          .join("")}</ul></div>`
      : "";

  const subject = `New message · ${p.name}`;
  const html = `
  <div style="background:#f1f5f9;padding:24px;font-family:Arial,Helvetica,sans-serif">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0">
      <div style="background:#0F4C5C;padding:18px 28px">
        <p style="margin:0;color:#ffffff;font-size:13px;letter-spacing:.08em;text-transform:uppercase">Blue Karma · Marketing Project Board</p>
        <p style="margin:4px 0 0;color:#C9A227;font-size:18px;font-weight:700">New message</p>
      </div>
      <div style="padding:24px 28px">
        <p style="margin:0 0 4px;color:#0f172a"><strong>${escapeHtml(c.author)}</strong> posted on</p>
        <h2 style="margin:0 0 12px;color:#0F4C5C;font-size:20px">${escapeHtml(p.name)}</h2>
        <div style="padding:12px 14px;background:#f8fafc;border-left:3px solid #C9A227;border-radius:4px;color:#0f172a;white-space:pre-wrap">${body ? escapeHtml(body) : `<em style="color:#64748b">${placeholder}</em>`}</div>
        <p style="margin:8px 0 0;color:#94a3b8;font-size:12px">${escapeHtml(when)} UTC</p>
        ${attHtml}
        ${link ? `<p style="margin:24px 0 0"><a href="${link}" style="background:#C9A227;color:#0F4C5C;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:700;display:inline-block">Open the conversation</a></p>` : ""}
      </div>
      <div style="padding:14px 28px;background:#f8fafc;border-top:1px solid #e2e8f0">
        <p style="margin:0;color:#94a3b8;font-size:12px">You're receiving this because you own or are assigned to this project.</p>
      </div>
    </div>
  </div>`;

  try {
    await sendMail({ to: recipients, subject, html, text });
  } catch (e) {
    return {
      ok: false,
      sent: 0,
      message:
        e instanceof Error ? `Could not send: ${e.message}` : "Could not send.",
      projectId: p.id,
    };
  }
  return {
    ok: true,
    sent: recipients.length,
    message: `Notified ${recipients.length} ${recipients.length === 1 ? "person" : "people"}.`,
    projectId: p.id,
  };
}
