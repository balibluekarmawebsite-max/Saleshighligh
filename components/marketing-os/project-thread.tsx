"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FileText, Link2, Paperclip, Send, Trash2, X } from "lucide-react";

import {
  addProjectAttachment,
  addProjectCommentAction,
  deleteProjectAttachmentAction,
  deleteProjectCommentAction,
  getProjectThreadAction,
  notifyProjectCommentAction,
} from "@/app/marketing-os/projects/thread-actions";
import type {
  ProjectAttachmentRow,
  ProjectThread as Thread,
} from "@/lib/marketing-os/projects";

function fmtTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function AttachmentChip({
  a,
  onDelete,
  busy,
}: {
  a: ProjectAttachmentRow;
  onDelete: () => void;
  busy: boolean;
}) {
  const Icon = a.kind === "LINK" ? Link2 : FileText;
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-border bg-background/50 px-2 py-1 text-[11px]">
      <Icon className="h-3 w-3 shrink-0 text-muted-foreground" />
      <a
        href={a.url}
        target="_blank"
        rel="noreferrer"
        className="max-w-[180px] truncate text-brand-teal hover:underline"
      >
        {a.name}
      </a>
      <button
        type="button"
        onClick={onDelete}
        disabled={busy}
        className="text-variance-negative hover:opacity-80 disabled:opacity-50"
        aria-label="Remove attachment"
      >
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}

function AttachAdder({
  commentId,
  onFile,
  onLink,
  busy,
}: {
  commentId: string | null;
  onFile: (f: File | undefined, commentId: string | null) => void;
  onLink: (url: string, name: string, commentId: string | null) => void;
  busy: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [linkMode, setLinkMode] = useState(false);
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const btn =
    "inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground hover:text-foreground disabled:opacity-50";
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <input
        ref={fileRef}
        type="file"
        accept="image/*,application/pdf,.xlsx,.xls,.doc,.docx,.ppt,.pptx,.csv,.txt"
        className="hidden"
        onChange={(e) => {
          onFile(e.target.files?.[0], commentId);
          if (fileRef.current) fileRef.current.value = "";
        }}
      />
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        disabled={busy}
        className={btn}
      >
        <Paperclip className="h-3 w-3" /> File
      </button>
      <button
        type="button"
        onClick={() => setLinkMode((v) => !v)}
        disabled={busy}
        className={btn}
      >
        <Link2 className="h-3 w-3" /> Link
      </button>
      {linkMode && (
        <span className="flex items-center gap-1">
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://…"
            className="w-36 rounded-md border border-border bg-card px-1.5 py-0.5 text-[11px] text-foreground placeholder:text-muted-foreground focus:border-brand-teal focus:outline-none"
          />
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Label"
            className="w-24 rounded-md border border-border bg-card px-1.5 py-0.5 text-[11px] text-foreground placeholder:text-muted-foreground focus:border-brand-teal focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              if (/^https?:\/\/.+/i.test(url)) {
                onLink(url, name, commentId);
                setUrl("");
                setName("");
                setLinkMode(false);
              }
            }}
            className="rounded-md border border-brand-teal px-1.5 py-0.5 text-[11px] font-medium text-brand-teal hover:bg-brand-teal/10"
          >
            Add
          </button>
        </span>
      )}
    </div>
  );
}

export function ProjectThread({ projectId }: { projectId: string }) {
  const [thread, setThread] = useState<Thread | null>(null);
  const [loading, setLoading] = useState(true);
  const [body, setBody] = useState("");
  const [posting, setPosting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Composer attachments — collected before the message is posted, then uploaded
  // against the new comment.
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [pendingLinks, setPendingLinks] = useState<
    { url: string; name: string }[]
  >([]);
  const [composerLink, setComposerLink] = useState(false);
  const [composerUrl, setComposerUrl] = useState("");
  const [composerLabel, setComposerLabel] = useState("");
  const composerFileRef = useRef<HTMLInputElement>(null);
  const pendingCount = pendingFiles.length + pendingLinks.length;

  const load = useCallback(async () => {
    const r = await getProjectThreadAction(projectId);
    setThread(r.ok && r.thread ? r.thread : { comments: [], attachments: [] });
    setLoading(false);
  }, [projectId]);
  useEffect(() => {
    void load();
  }, [load]);

  function postComment() {
    const text = body.trim();
    const hasAtt = pendingFiles.length + pendingLinks.length > 0;
    if (!text && !hasAtt) return;
    setPosting(true);
    setMsg(null);
    setNotice(null);
    void (async () => {
      try {
        const r = await addProjectCommentAction({
          projectId,
          body: text,
          hasAttachments: hasAtt,
        });
        if (!r.ok || !r.id) {
          setMsg(r.message ?? "Could not post.");
          return;
        }
        const commentId = r.id;
        let attachErr = false;
        for (const file of pendingFiles) {
          const fd = new FormData();
          fd.set("projectId", projectId);
          fd.set("commentId", commentId);
          fd.set("kind", "FILE");
          fd.set("file", file);
          const fr = await addProjectAttachment(fd);
          if (!fr.ok) attachErr = true;
        }
        for (const l of pendingLinks) {
          const fd = new FormData();
          fd.set("projectId", projectId);
          fd.set("commentId", commentId);
          fd.set("kind", "LINK");
          fd.set("url", l.url);
          fd.set("name", l.name);
          const lr = await addProjectAttachment(fd);
          if (!lr.ok) attachErr = true;
        }
        // Email the owner + assigned team (author excluded). Best-effort — the
        // outcome is surfaced to the user but never blocks the post.
        const notifyRes = await notifyProjectCommentAction(commentId).catch(
          () => null,
        );
        setBody("");
        setPendingFiles([]);
        setPendingLinks([]);
        setComposerLink(false);
        setComposerUrl("");
        setComposerLabel("");
        setMsg(
          attachErr ? "Message posted, but some attachments failed." : null,
        );
        if (notifyRes) {
          setNotice(
            notifyRes.sent > 0
              ? `Posted · emailed ${notifyRes.sent} ${notifyRes.sent === 1 ? "person" : "people"}.`
              : `Posted · ${notifyRes.message ?? "no one was emailed."}`,
          );
        } else {
          setNotice("Posted · could not send email notifications.");
        }
        await load();
      } finally {
        setPosting(false);
      }
    })();
  }
  function removeComment(id: string) {
    if (!confirm("Delete this message and its attachments?")) return;
    setBusy(true);
    void (async () => {
      try {
        await deleteProjectCommentAction(id);
        await load();
      } finally {
        setBusy(false);
      }
    })();
  }
  function removeAttachment(id: string) {
    setBusy(true);
    void (async () => {
      try {
        await deleteProjectAttachmentAction(id);
        await load();
      } finally {
        setBusy(false);
      }
    })();
  }
  function onFile(file: File | undefined, commentId: string | null) {
    if (!file) return;
    setBusy(true);
    setMsg(null);
    void (async () => {
      try {
        const fd = new FormData();
        fd.set("projectId", projectId);
        if (commentId) fd.set("commentId", commentId);
        fd.set("kind", "FILE");
        fd.set("file", file);
        const r = await addProjectAttachment(fd);
        if (!r.ok) setMsg(r.message ?? "Could not add file.");
        else await load();
      } finally {
        setBusy(false);
      }
    })();
  }
  function onLink(url: string, name: string, commentId: string | null) {
    setBusy(true);
    setMsg(null);
    void (async () => {
      try {
        const fd = new FormData();
        fd.set("projectId", projectId);
        if (commentId) fd.set("commentId", commentId);
        fd.set("kind", "LINK");
        fd.set("url", url);
        fd.set("name", name);
        const r = await addProjectAttachment(fd);
        if (!r.ok) setMsg(r.message ?? "Could not add link.");
        else await load();
      } finally {
        setBusy(false);
      }
    })();
  }

  const t = thread ?? { comments: [], attachments: [] };

  return (
    <div className="space-y-4">
      {/* Project attachments */}
      <div className="rounded-md border border-border p-3">
        <p className="mb-2 text-xs font-semibold text-foreground">
          Attachments{" "}
          {t.attachments.length > 0 && (
            <span className="font-normal text-muted-foreground">
              ({t.attachments.length})
            </span>
          )}
        </p>
        {t.attachments.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {t.attachments.map((a) => (
              <AttachmentChip
                key={a.id}
                a={a}
                busy={busy}
                onDelete={() => removeAttachment(a.id)}
              />
            ))}
          </div>
        )}
        <AttachAdder
          commentId={null}
          onFile={onFile}
          onLink={onLink}
          busy={busy}
        />
        <p className="mt-1 text-[10px] text-muted-foreground">
          PDF, Excel, Word, CSV, images or a link (max 20 MB).
        </p>
      </div>

      {/* Conversation */}
      <div className="rounded-md border border-border p-3">
        <p className="mb-2 text-xs font-semibold text-foreground">
          Conversation{" "}
          {t.comments.length > 0 && (
            <span className="font-normal text-muted-foreground">
              ({t.comments.length})
            </span>
          )}
        </p>
        {loading ? (
          <p className="text-xs text-muted-foreground">Loading…</p>
        ) : t.comments.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No messages yet — start the conversation below.
          </p>
        ) : (
          <ul className="space-y-3">
            {t.comments.map((c) => (
              <li
                key={c.id}
                className="border-glass-border/60 border-b pb-3 last:border-0 last:pb-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    {c.author}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-[11px] tabular-nums text-muted-foreground">
                      {fmtTime(c.createdAt)}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeComment(c.id)}
                      disabled={busy}
                      className="rounded p-0.5 text-variance-negative hover:bg-variance-negative/10 disabled:opacity-50"
                      aria-label="Delete message"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                </div>
                <p className="mt-0.5 whitespace-pre-wrap text-sm text-foreground">
                  {c.body}
                </p>
                {c.attachments.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {c.attachments.map((a) => (
                      <AttachmentChip
                        key={a.id}
                        a={a}
                        busy={busy}
                        onDelete={() => removeAttachment(a.id)}
                      />
                    ))}
                  </div>
                )}
                <div className="mt-1.5">
                  <AttachAdder
                    commentId={c.id}
                    onFile={onFile}
                    onLink={onLink}
                    busy={busy}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}

        {/* Composer */}
        <div className="mt-3 space-y-1.5">
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                postComment();
              }
            }}
            rows={2}
            placeholder="Write a message…  (⌘/Ctrl + Enter to send)"
            className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-brand-teal focus:outline-none"
          />

          {/* Pending attachments for this message */}
          {pendingCount > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {pendingFiles.map((f, i) => (
                <span
                  key={`f-${i}`}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-background/50 px-2 py-1 text-[11px]"
                >
                  <FileText className="h-3 w-3 shrink-0 text-muted-foreground" />
                  <span className="max-w-[180px] truncate">{f.name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setPendingFiles((p) => p.filter((_, j) => j !== i))
                    }
                    disabled={posting}
                    className="text-variance-negative hover:opacity-80 disabled:opacity-50"
                    aria-label="Remove file"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              {pendingLinks.map((l, i) => (
                <span
                  key={`l-${i}`}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-background/50 px-2 py-1 text-[11px]"
                >
                  <Link2 className="h-3 w-3 shrink-0 text-muted-foreground" />
                  <span className="max-w-[180px] truncate text-brand-teal">
                    {l.name || l.url}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPendingLinks((p) => p.filter((_, j) => j !== i))
                    }
                    disabled={posting}
                    className="text-variance-negative hover:opacity-80 disabled:opacity-50"
                    aria-label="Remove link"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* Link entry */}
          {composerLink && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                value={composerUrl}
                onChange={(e) => setComposerUrl(e.target.value)}
                placeholder="https://…"
                className="w-48 rounded-md border border-border bg-card px-2 py-1 text-[11px] text-foreground placeholder:text-muted-foreground focus:border-brand-teal focus:outline-none"
              />
              <input
                value={composerLabel}
                onChange={(e) => setComposerLabel(e.target.value)}
                placeholder="Label (optional)"
                className="w-32 rounded-md border border-border bg-card px-2 py-1 text-[11px] text-foreground placeholder:text-muted-foreground focus:border-brand-teal focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const u = composerUrl.trim();
                  if (!/^https?:\/\/.+/i.test(u)) return;
                  setPendingLinks((p) => [
                    ...p,
                    {
                      url: u,
                      name:
                        composerLabel.trim() ||
                        u.replace(/^https?:\/\//i, "").slice(0, 60),
                    },
                  ]);
                  setComposerUrl("");
                  setComposerLabel("");
                  setComposerLink(false);
                }}
                className="rounded-md border border-brand-teal px-2 py-1 text-[11px] font-medium text-brand-teal hover:bg-brand-teal/10"
              >
                Add link
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={postComment}
              disabled={posting || (!body.trim() && pendingCount === 0)}
              className="inline-flex items-center gap-1.5 rounded-md bg-brand-teal px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-teal/90 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" /> {posting ? "Posting…" : "Post"}
            </button>
            <input
              ref={composerFileRef}
              type="file"
              multiple
              accept="image/*,application/pdf,.xlsx,.xls,.doc,.docx,.ppt,.pptx,.csv,.txt"
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                if (files.length)
                  setPendingFiles((p) => [...p, ...files]);
                if (composerFileRef.current) composerFileRef.current.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => composerFileRef.current?.click()}
              disabled={posting}
              className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1.5 text-[11px] text-muted-foreground hover:text-foreground disabled:opacity-50"
            >
              <Paperclip className="h-3 w-3" /> Attach
            </button>
            <button
              type="button"
              onClick={() => setComposerLink((v) => !v)}
              disabled={posting}
              className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1.5 text-[11px] text-muted-foreground hover:text-foreground disabled:opacity-50"
            >
              <Link2 className="h-3 w-3" /> Link
            </button>
            {msg && (
              <span className="text-[11px] text-variance-negative">{msg}</span>
            )}
          </div>
          {notice && (
            <p className="text-[11px] text-muted-foreground">{notice}</p>
          )}
          <p className="text-[10px] text-muted-foreground">
            Attach images, PDF, Excel, Word, CSV or a link (max 20 MB each). The
            project owner and assigned team are emailed when you post.
          </p>
        </div>
      </div>
    </div>
  );
}
