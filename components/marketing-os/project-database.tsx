"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  CheckSquare,
  KanbanSquare,
  Lock,
  Mail,
  Plus,
  RotateCcw,
  Square,
  Table as TableIcon,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";

import {
  bulkCreateMarketingProjectsAction,
  createMarketingProjectAction,
  createProjectTaskAction,
  archiveProjectAction,
  deleteProjectTaskAction,
  extractMarketingProjectsAction,
  listArchivedProjectsAction,
  listDeletedProjectsAction,
  listMarketingProjectsAction,
  listMarketingTeamAction,
  listProjectTasksAction,
  moveProjectAction,
  notifyProjectOwnerAction,
  purgeProjectAction,
  restoreProjectAction,
  setProjectTaskAssigneesAction,
  softDeleteProjectAction,
  toggleProjectTaskAction,
  unarchiveProjectAction,
  updateMarketingProjectAction,
} from "@/app/marketing-os/projects/actions";
import {
  UploadControls,
  type UploadImage,
} from "@/components/sales/upload-controls";
import { ProjectThread } from "@/components/marketing-os/project-thread";
import { todayYmd } from "@/lib/marketing-os/calendar";
import {
  GROUP_FIELDS,
  MARKETING_PROJECT_PRIORITIES,
  MARKETING_PROJECT_STATUSES,
  PROJECT_STAGES,
  PROJECT_UNITS,
  STATUS_META,
  byDue,
  groupColumns,
  priorityMeta,
  progressColor,
  projectUnitsLabel,
  statusMeta,
  type GroupField,
  type MarketingProjectPriority,
  type MarketingProjectRow,
  type MarketingProjectStatus,
  type MarketingTeamMember,
  type ProjectDraft,
  type ProjectTaskRow,
} from "@/lib/marketing-os/projects";
import { TimelineBar } from "@/components/marketing-os/timeline-bar";
import { buildTimeline } from "@/lib/marketing-os/timelines";
import { cn } from "@/lib/utils";

type ViewMode = "board" | "table" | "archived" | "recycle";
type Editor = ({ id: string | null } & Omit<ProjectDraft, "due" | "unit">) & {
  due: string;
};

const MON = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
function fmtDue(ymd: string | null): string {
  if (!ymd) return "—";
  const [, m, d] = ymd.split("-");
  return `${Number(d)} ${MON[Number(m) - 1] ?? m}`;
}

function groupValue(p: MarketingProjectRow, field: GroupField): string {
  if (field === "status") return p.status;
  if (field === "priority") return p.priority;
  if (field === "stage") return p.stage;
  return (field === "owner" ? p.owner : p.unit) ?? "";
}

function emptyEditor(): Editor {
  return {
    id: null,
    name: "",
    units: [],
    owner: null,
    priority: "MEDIUM",
    stage: "Brief",
    status: "ON_TRACK",
    progress: 0,
    // Default new projects to timeline-driven progress so ticking a phase moves
    // the % out of the box. Can be turned off per project to set the % by hand.
    autoProgress: true,
    assigneeIds: [],
    due: "",
    notes: null,
  };
}

export function ProjectDatabase() {
  const [projects, setProjects] = useState<MarketingProjectRow[]>([]);
  const [team, setTeam] = useState<MarketingTeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<ViewMode>("board");
  const [groupBy, setGroupBy] = useState<GroupField>("status");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);

  // Lifecycle: permissions, archive + recycle-bin lists, delete confirm.
  const [canDelete, setCanDelete] = useState(false);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [archived, setArchived] = useState<MarketingProjectRow[]>([]);
  const [deleted, setDeleted] = useState<MarketingProjectRow[]>([]);
  const [confirmDel, setConfirmDel] = useState<{
    id: string;
    name: string;
    mode: "soft" | "purge";
  } | null>(null);
  const [confirmPw, setConfirmPw] = useState("");
  const [lifeBusy, setLifeBusy] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [impText, setImpText] = useState("");
  const [impImage, setImpImage] = useState<UploadImage>(null);
  const [impBusy, setImpBusy] = useState<null | "read" | "add">(null);
  const [preview, setPreview] = useState<ProjectDraft[] | null>(null);
  const [impMsg, setImpMsg] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  const loadGen = useRef(0);
  const today = todayYmd();

  const load = useCallback(async () => {
    const gen = ++loadGen.current;
    const r = await listMarketingProjectsAction();
    if (gen !== loadGen.current) return;
    setProjects(r.ok ? (r.projects ?? []) : []);
    setCanDelete(r.canDelete ?? false);
    setNeedsPassword(r.needsPassword ?? false);
    setLoading(false);
  }, []);

  const loadArchived = useCallback(async () => {
    const r = await listArchivedProjectsAction();
    if (r.ok) setArchived(r.projects ?? []);
  }, []);
  const loadDeleted = useCallback(async () => {
    const r = await listDeletedProjectsAction();
    if (r.ok) setDeleted(r.projects ?? []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadArchived();
    void loadDeleted();
  }, [loadArchived, loadDeleted]);

  useEffect(() => {
    void listMarketingTeamAction().then((r) => {
      if (r.ok && r.team) setTeam(r.team);
    });
  }, []);

  function requestDelete(id: string) {
    const p = [...projects, ...archived].find((x) => x.id === id);
    setConfirmPw("");
    setConfirmDel({ id, name: p?.name ?? "this project", mode: "soft" });
  }
  function requestPurge(id: string) {
    const p = deleted.find((x) => x.id === id);
    setConfirmPw("");
    setConfirmDel({ id, name: p?.name ?? "this project", mode: "purge" });
  }
  async function confirmDelete() {
    if (!confirmDel) return;
    setLifeBusy(true);
    const { id, mode } = confirmDel;
    const r =
      mode === "soft"
        ? await softDeleteProjectAction({
            id,
            password: confirmPw || undefined,
          })
        : await purgeProjectAction({ id, password: confirmPw || undefined });
    setLifeBusy(false);
    if (r.ok) {
      setConfirmDel(null);
      setConfirmPw("");
      setEditor(null);
      await Promise.all([load(), loadArchived(), loadDeleted()]);
      setMsg({
        ok: true,
        text:
          mode === "soft"
            ? "Moved to the recycle bin."
            : "Permanently deleted.",
      });
    } else {
      setMsg({ ok: false, text: r.message ?? "Could not delete." });
    }
  }
  async function archiveProject(id: string) {
    setLifeBusy(true);
    const r = await archiveProjectAction(id);
    setLifeBusy(false);
    if (r.ok) {
      setEditor(null);
      await Promise.all([load(), loadArchived()]);
      setMsg({ ok: true, text: "Project archived." });
    } else {
      setMsg({ ok: false, text: r.message ?? "Could not archive." });
    }
  }
  async function unarchiveProject(id: string) {
    const r = await unarchiveProjectAction(id);
    if (r.ok) {
      await Promise.all([load(), loadArchived()]);
      setMsg({ ok: true, text: "Moved back to active." });
    } else setMsg({ ok: false, text: r.message ?? "Could not unarchive." });
  }
  async function restoreProject(id: string) {
    const r = await restoreProjectAction(id);
    if (r.ok) {
      await Promise.all([load(), loadDeleted()]);
      setMsg({ ok: true, text: "Project restored." });
    } else setMsg({ ok: false, text: r.message ?? "Could not restore." });
  }

  function openEdit(p: MarketingProjectRow) {
    setMsg(null);
    setEditor({
      id: p.id,
      name: p.name,
      units: p.units,
      owner: p.owner,
      priority: p.priority,
      stage: p.stage,
      status: p.status,
      progress: p.progress,
      autoProgress: p.autoProgress,
      assigneeIds: p.assigneeIds,
      due: p.due ?? "",
      notes: p.notes,
    });
  }

  function saveEditor() {
    if (!editor) return;
    setSaving(true);
    setMsg(null);
    void (async () => {
      try {
        const draft: ProjectDraft = {
          name: editor.name,
          unit: editor.units[0] ?? null,
          units: editor.units,
          owner: editor.owner?.trim() || null,
          priority: editor.priority,
          stage: editor.stage,
          status: editor.status,
          progress: editor.progress,
          autoProgress: editor.autoProgress,
          assigneeIds: editor.assigneeIds,
          due: editor.due || null,
          notes: editor.notes?.trim() || null,
        };
        const r = editor.id
          ? await updateMarketingProjectAction({ id: editor.id, ...draft })
          : await createMarketingProjectAction(draft);
        if (r.ok) {
          setEditor(null);
          await load();
          if (r.message) setMsg({ ok: true, text: r.message });
        } else {
          setMsg({ ok: false, text: r.message ?? "Could not save." });
        }
      } finally {
        setSaving(false);
      }
    })();
  }

  function onDrop(colKey: string) {
    const id = dragId;
    setDragId(null);
    setDragOver(null);
    if (!id) return;
    const p = projects.find((x) => x.id === id);
    if (!p || groupValue(p, groupBy) === colKey) return;
    // Optimistic: patch locally, then persist.
    setProjects((prev) =>
      prev.map((x) =>
        x.id !== id
          ? x
          : groupBy === "owner"
            ? { ...x, owner: colKey || null }
            : groupBy === "unit"
              ? { ...x, unit: colKey || null, units: colKey ? [colKey] : [] }
              : { ...x, [groupBy]: colKey },
      ),
    );
    void moveProjectAction({ id, field: groupBy, value: colKey }).then((r) => {
      if (!r.ok) void load(); // revert to server truth on failure
    });
  }

  function readImport() {
    setImpMsg(null);
    setImpBusy("read");
    void (async () => {
      try {
        const r = await extractMarketingProjectsAction({
          text: impText.trim() || null,
          imageBase64: impImage?.base64 ?? null,
          imageMediaType: impImage?.mediaType ?? null,
          refYear: Number(today.slice(0, 4)),
        });
        if (r.ok && r.projects) {
          setPreview(r.projects);
          setImpMsg({
            ok: true,
            text: `Read ${r.projects.length} project(s) — review, then add.`,
          });
        } else {
          setPreview(null);
          setImpMsg({ ok: false, text: r.error ?? "Could not read that." });
        }
      } finally {
        setImpBusy(null);
      }
    })();
  }

  function addImported() {
    if (!preview || preview.length === 0) return;
    setImpBusy("add");
    void (async () => {
      try {
        const r = await bulkCreateMarketingProjectsAction(preview);
        if (r.ok) {
          setImportOpen(false);
          setImpText("");
          setImpImage(null);
          setPreview(null);
          setImpMsg(null);
          setMsg({ ok: true, text: `Added ${r.count} project(s).` });
          await load();
        } else {
          setImpMsg({ ok: false, text: r.message ?? "Could not add." });
        }
      } finally {
        setImpBusy(null);
      }
    })();
  }

  const columns = groupColumns(projects, groupBy);

  return (
    <div className="space-y-4">
      {/* Summary chips */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-card border border-glass-border bg-glass-strong px-3 py-1.5 text-sm shadow-soft backdrop-blur">
          <span className="font-semibold text-foreground">
            {projects.length}
          </span>{" "}
          <span className="text-muted-foreground">projects</span>
        </span>
        {STATUS_META.map((m) => {
          const n = projects.filter((p) => p.status === m.value).length;
          return (
            <span
              key={m.value}
              className="inline-flex items-center gap-1.5 rounded-card border border-glass-border bg-glass-strong px-3 py-1.5 text-sm shadow-soft backdrop-blur"
            >
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[11px] font-medium",
                  m.chip,
                )}
              >
                {m.label}
              </span>
              <span className="font-semibold tabular-nums text-foreground">
                {n}
              </span>
            </span>
          );
        })}
        {msg && (
          <span
            className={cn(
              "ml-auto text-xs font-medium",
              msg.ok ? "text-variance-positive" : "text-variance-negative",
            )}
          >
            {msg.text}
          </span>
        )}
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 rounded-md border border-glass-border p-0.5">
          {(
            [
              ["board", KanbanSquare, "Board"],
              ["table", TableIcon, "Table"],
            ] as [ViewMode, typeof KanbanSquare, string][]
          ).map(([v, Icon, label]) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={cn(
                "flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors",
                view === v
                  ? "bg-brand-teal text-white"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setView("archived")}
            className={cn(
              "flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors",
              view === "archived"
                ? "bg-brand-teal text-white"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Archive className="h-3.5 w-3.5" />
            Archived{archived.length > 0 ? ` (${archived.length})` : ""}
          </button>
          <button
            type="button"
            onClick={() => setView("recycle")}
            className={cn(
              "flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors",
              view === "recycle"
                ? "bg-brand-teal text-white"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Recycle bin{deleted.length > 0 ? ` (${deleted.length})` : ""}
          </button>
        </div>

        {view === "board" && (
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            Group by
            <select
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as GroupField)}
              className="rounded-md border border-glass-border bg-card px-2 py-1 text-xs text-foreground focus:border-brand-teal focus:outline-none"
            >
              {GROUP_FIELDS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setImportOpen(true);
              setPreview(null);
              setImpMsg(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-brand-teal px-2.5 py-1.5 text-xs font-medium text-brand-teal hover:bg-brand-teal/10"
          >
            <Upload className="h-3.5 w-3.5" /> Import with AI
          </button>
          <button
            type="button"
            onClick={() => {
              setMsg(null);
              setEditor(emptyEditor());
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-brand-gold px-2.5 py-1.5 text-xs font-medium text-brand-teal hover:bg-brand-gold/90"
          >
            <Plus className="h-3.5 w-3.5" /> Add project
          </button>
        </div>
      </div>

      {loading ? (
        <div className="rounded-card border border-glass-border bg-glass-strong p-10 text-center text-sm text-muted-foreground shadow-soft backdrop-blur">
          Loading…
        </div>
      ) : view === "archived" ? (
        <LifecycleList
          rows={archived}
          kind="archived"
          canDelete={canDelete}
          busy={lifeBusy}
          onPrimary={unarchiveProject}
          onDelete={requestDelete}
          onOpen={openEdit}
        />
      ) : view === "recycle" ? (
        <LifecycleList
          rows={deleted}
          kind="recycle"
          canDelete={canDelete}
          busy={lifeBusy}
          onPrimary={restoreProject}
          onDelete={requestPurge}
          onOpen={null}
        />
      ) : projects.length === 0 ? (
        <div className="rounded-card border border-glass-border bg-glass-strong p-10 text-center text-sm text-muted-foreground shadow-soft backdrop-blur">
          No projects yet. Add one, or import a list with AI.
        </div>
      ) : view === "board" ? (
        <div className="overflow-x-auto pb-2">
          <div
            className="flex gap-3"
            style={{ minWidth: Math.max(columns.length * 240, 760) }}
          >
            {columns.map((col) => (
              <div
                key={col.key || "_none"}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(col.key || "_none");
                }}
                onDragLeave={() =>
                  setDragOver((k) => (k === (col.key || "_none") ? null : k))
                }
                onDrop={(e) => {
                  e.preventDefault();
                  onDrop(col.key);
                }}
                className={cn(
                  "flex w-60 shrink-0 flex-col rounded-card border bg-glass-strong shadow-soft backdrop-blur",
                  dragOver === (col.key || "_none")
                    ? "border-brand-teal"
                    : "border-glass-border",
                )}
              >
                <div className="flex items-center justify-between border-b border-glass-border px-3 py-2">
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                      col.chip ?? "bg-secondary text-foreground",
                    )}
                  >
                    {col.label}
                  </span>
                  <span className="text-[11px] font-medium text-muted-foreground">
                    {col.items.length}
                  </span>
                </div>
                <div className="space-y-2 p-2">
                  {[...col.items].sort(byDue).map((p) => (
                    <BoardCard
                      key={p.id}
                      p={p}
                      today={today}
                      onClick={() => openEdit(p)}
                      onDragStart={() => setDragId(p.id)}
                      onDragEnd={() => setDragId(null)}
                    />
                  ))}
                  {col.items.length === 0 && (
                    <p className="px-1 py-6 text-center text-[11px] text-muted-foreground">
                      Drop here
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <ProjectTable
          rows={[...projects].sort(byDue)}
          today={today}
          canDelete={canDelete}
          onEdit={openEdit}
          onDelete={requestDelete}
        />
      )}

      {editor && (
        <ProjectEditor
          editor={editor}
          setEditor={setEditor}
          onSave={saveEditor}
          onDelete={requestDelete}
          onArchive={archiveProject}
          canDelete={canDelete}
          saving={saving}
          msg={msg}
          team={team}
          reloadProjects={load}
        />
      )}

      {importOpen && (
        <ImportPanel
          text={impText}
          onText={setImpText}
          image={impImage}
          onImage={setImpImage}
          onRead={readImport}
          onAdd={addImported}
          onClose={() => setImportOpen(false)}
          busy={impBusy}
          preview={preview}
          msg={impMsg}
        />
      )}

      {confirmDel && (
        <ConfirmDeleteModal
          name={confirmDel.name}
          mode={confirmDel.mode}
          needsPassword={needsPassword}
          password={confirmPw}
          onPassword={setConfirmPw}
          busy={lifeBusy}
          onConfirm={confirmDelete}
          onClose={() => setConfirmDel(null)}
        />
      )}
    </div>
  );
}

/** Archived / recycle-bin list with restore + delete actions. */
function LifecycleList({
  rows,
  kind,
  canDelete,
  busy,
  onPrimary,
  onDelete,
  onOpen,
}: {
  rows: MarketingProjectRow[];
  kind: "archived" | "recycle";
  canDelete: boolean;
  busy: boolean;
  onPrimary: (id: string) => void;
  onDelete: (id: string) => void;
  onOpen: ((p: MarketingProjectRow) => void) | null;
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-card border border-dashed border-glass-border bg-glass-strong p-10 text-center text-sm text-muted-foreground shadow-soft backdrop-blur">
        {kind === "archived"
          ? "No archived projects. Archive a project from its editor to park it here."
          : "The recycle bin is empty. Deleted projects land here and can be restored."}
      </div>
    );
  }
  return (
    <div className="overflow-hidden rounded-card border border-glass-border bg-glass-strong shadow-soft backdrop-blur">
      <ul className="divide-glass-border/60 divide-y">
        {rows.map((p) => {
          const when = kind === "archived" ? p.archivedAt : p.deletedAt;
          const whenBy = kind === "archived" ? p.archivedBy : p.deletedBy;
          return (
            <li
              key={p.id}
              className="flex items-center justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">
                  {onOpen ? (
                    <button
                      type="button"
                      onClick={() => onOpen(p)}
                      className="hover:underline"
                    >
                      {p.name}
                    </button>
                  ) : (
                    p.name
                  )}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {[projectUnitsLabel(p), p.owner].filter(Boolean).join(" · ") ||
                    "—"}
                  {when
                    ? ` · ${kind === "archived" ? "archived" : "deleted"} ${when.slice(0, 10)}`
                    : ""}
                  {whenBy ? ` by ${whenBy}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => onPrimary(p.id)}
                  disabled={busy || (kind === "recycle" && !canDelete)}
                  className="inline-flex items-center gap-1 rounded-md border border-glass-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
                >
                  {kind === "archived" ? (
                    <>
                      <ArchiveRestore className="h-3.5 w-3.5" /> Unarchive
                    </>
                  ) : (
                    <>
                      <RotateCcw className="h-3.5 w-3.5" /> Restore
                    </>
                  )}
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => onDelete(p.id)}
                    disabled={busy}
                    className="inline-flex items-center gap-1 rounded-md border border-variance-negative/40 px-2.5 py-1.5 text-xs font-medium text-variance-negative transition-colors hover:bg-variance-negative/10 disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {kind === "archived" ? "Delete" : "Delete forever"}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Password-confirmed delete / purge dialog. */
function ConfirmDeleteModal({
  name,
  mode,
  needsPassword,
  password,
  onPassword,
  busy,
  onConfirm,
  onClose,
}: {
  name: string;
  mode: "soft" | "purge";
  needsPassword: boolean;
  password: string;
  onPassword: (v: string) => void;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const purge = mode === "purge";
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/40 p-4 backdrop-blur-sm">
      <div className="my-auto w-full max-w-md rounded-card border border-glass-border bg-background p-5 shadow-soft">
        <div className="mb-2 flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-variance-negative/10 text-variance-negative">
            <Trash2 className="h-4 w-4" />
          </span>
          <h3 className="text-lg font-semibold text-foreground">
            {purge ? "Delete permanently?" : "Delete project?"}
          </h3>
        </div>
        <p className="text-sm text-muted-foreground">
          {purge ? (
            <>
              <span className="font-medium text-foreground">{name}</span> will
              be permanently deleted. This cannot be undone.
            </>
          ) : (
            <>
              <span className="font-medium text-foreground">{name}</span> will
              be moved to the recycle bin. You can restore it later.
            </>
          )}
        </p>
        {needsPassword && (
          <label className="mt-3 block">
            <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Lock className="h-3.5 w-3.5" /> Confirm with your password
            </span>
            <input
              type="password"
              value={password}
              onChange={(e) => onPassword(e.target.value)}
              autoFocus
              placeholder="Your account password"
              className="w-full rounded-md border border-glass-border bg-card px-3 py-2 text-sm outline-none focus:border-brand-teal"
            />
          </label>
        )}
        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy || (needsPassword && !password)}
            className="rounded-md bg-variance-negative px-4 py-1.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {busy
              ? "Working…"
              : purge
                ? "Delete forever"
                : "Move to recycle bin"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Board card ───────────────────────────────────────────────────────────────

function ProgressBar({ value }: { value: number }) {
  return (
    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary/50">
      <div
        className={cn(
          "h-full rounded-full transition-all",
          progressColor(value),
        )}
        style={{ width: `${value}%` }}
      />
    </div>
  );
}

function BoardCard({
  p,
  today,
  onClick,
  onDragStart,
  onDragEnd,
}: {
  p: MarketingProjectRow;
  today: string;
  onClick: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  const overdue = p.due != null && p.due < today && p.status !== "DONE";
  return (
    <div
      draggable
      onDragStart={(e) => {
        onDragStart();
        e.dataTransfer.effectAllowed = "move";
      }}
      onDragEnd={onDragEnd}
      onClick={onClick}
      className="cursor-pointer rounded-md border border-glass-border bg-background/50 p-2.5 hover:border-brand-teal/50"
    >
      <p className="text-xs font-medium leading-snug text-foreground">
        {p.name}
      </p>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <span
          className={cn(
            "rounded px-1.5 py-0.5 text-[10px] font-medium",
            priorityMeta(p.priority).chip,
          )}
        >
          {priorityMeta(p.priority).label}
        </span>
        <span className="truncate text-[11px] text-muted-foreground">
          {[projectUnitsLabel(p), p.owner].filter(Boolean).join(" · ") || "—"}
        </span>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <ProgressBar value={p.progress} />
        <span className="w-8 text-right text-[10px] tabular-nums text-muted-foreground">
          {p.progress}%
        </span>
      </div>
      <p
        className={cn(
          "mt-1 text-[10px] tabular-nums",
          overdue
            ? "font-medium text-variance-negative"
            : "text-muted-foreground",
        )}
      >
        Due {fmtDue(p.due)}
        {p.taskCount > 0 && (
          <span className="text-muted-foreground">
            {" · ✓ "}
            {p.doneCount}/{p.taskCount}
          </span>
        )}
      </p>
    </div>
  );
}

// ── Table ────────────────────────────────────────────────────────────────────

function ProjectTable({
  rows,
  today,
  canDelete,
  onEdit,
  onDelete,
}: {
  rows: MarketingProjectRow[];
  today: string;
  canDelete: boolean;
  onEdit: (p: MarketingProjectRow) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-card border border-glass-border bg-glass-strong shadow-soft backdrop-blur">
      <table className="w-full min-w-[840px] text-sm">
        <thead>
          <tr className="border-b border-glass-border text-left text-xs font-medium text-muted-foreground">
            <th className="px-4 py-2.5">Project</th>
            <th className="px-3 py-2.5">Unit</th>
            <th className="px-3 py-2.5">Owner</th>
            <th className="px-3 py-2.5">Priority</th>
            <th className="px-3 py-2.5">Stage</th>
            <th className="px-3 py-2.5">Status</th>
            <th className="w-40 px-3 py-2.5">Progress</th>
            <th className="px-3 py-2.5">Due</th>
            <th className="px-3 py-2.5" />
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const overdue =
              p.due != null && p.due < today && p.status !== "DONE";
            return (
              <tr
                key={p.id}
                className="border-glass-border/60 border-b last:border-0"
              >
                <td className="px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => onEdit(p)}
                    className="text-left font-medium text-foreground hover:underline"
                  >
                    {p.name}
                  </button>
                </td>
                <td className="px-3 py-2.5 text-muted-foreground">
                  {projectUnitsLabel(p) || "—"}
                </td>
                <td className="px-3 py-2.5 text-muted-foreground">
                  {p.owner ?? "—"}
                </td>
                <td className="px-3 py-2.5">
                  <span
                    className={cn(
                      "inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium",
                      priorityMeta(p.priority).chip,
                    )}
                  >
                    {priorityMeta(p.priority).label}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-muted-foreground">{p.stage}</td>
                <td className="px-3 py-2.5">
                  <span
                    className={cn(
                      "inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium",
                      statusMeta(p.status).chip,
                    )}
                  >
                    {statusMeta(p.status).label}
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <ProgressBar value={p.progress} />
                    <span className="w-8 text-right text-xs tabular-nums text-muted-foreground">
                      {p.progress}%
                    </span>
                  </div>
                </td>
                <td
                  className={cn(
                    "whitespace-nowrap px-3 py-2.5 tabular-nums",
                    overdue
                      ? "font-medium text-variance-negative"
                      : "text-muted-foreground",
                  )}
                >
                  {fmtDue(p.due)}
                </td>
                <td className="px-3 py-2.5 text-right">
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => onDelete(p.id)}
                      className="rounded p-1 text-variance-negative hover:bg-variance-negative/10"
                      aria-label="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── Editor modal ─────────────────────────────────────────────────────────────

const inputClass =
  "rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-brand-teal focus:outline-none";

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
      {label}
      {children}
    </label>
  );
}

const sameName = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Pick one or more people for a timeline phase: tick teammates and/or type a
 * name. Selection is by display name (phases aren't tied to user accounts).
 * Renders an inline panel (no absolute popover) so it never clips inside the
 * scrollable project modal.
 */
function PeoplePicker({
  team,
  value,
  onChange,
  autoOpen = false,
}: {
  team: MarketingTeamMember[];
  value: string[];
  onChange: (names: string[]) => void;
  /** Start with the list expanded (used when the picker is itself revealed on demand). */
  autoOpen?: boolean;
}) {
  const [open, setOpen] = useState(autoOpen);
  const [custom, setCustom] = useState("");

  const toggle = (name: string) => {
    const has = value.some((v) => sameName(v, name));
    onChange(
      has ? value.filter((v) => !sameName(v, name)) : [...value, name.trim()],
    );
  };
  const addCustom = () => {
    const n = custom.trim();
    if (n && !value.some((v) => sameName(v, n))) onChange([...value, n]);
    setCustom("");
  };

  return (
    <div className="w-full">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs font-medium text-brand-teal hover:bg-brand-teal/10"
      >
        <Users className="h-3 w-3" />
        {value.length > 0 ? "Edit people" : "Select people"}
      </button>
      {open && (
        <div className="mt-1 rounded-md border border-border bg-card p-2 shadow-soft">
          {team.length > 0 ? (
            <div className="max-h-36 space-y-0.5 overflow-y-auto">
              {team.map((m) => {
                const checked = value.some((v) => sameName(v, m.name));
                return (
                  <label
                    key={m.id}
                    className="flex items-center gap-2 rounded px-1 py-0.5 text-xs hover:bg-accent/40"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(m.name)}
                      className="accent-brand-teal"
                    />
                    <span className="min-w-0 truncate text-foreground">
                      {m.name}
                    </span>
                  </label>
                );
              })}
            </div>
          ) : (
            <p className="px-1 text-[11px] text-muted-foreground">
              No Marketing OS team yet — type a name below.
            </p>
          )}
          <div className="mt-1.5 flex items-center gap-1 border-t border-border pt-1.5">
            <input
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addCustom();
                }
              }}
              placeholder="Add a name…"
              className="min-w-0 flex-1 rounded border border-border bg-card px-1.5 py-0.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-brand-teal focus:outline-none"
            />
            <button
              type="button"
              onClick={addCustom}
              disabled={!custom.trim()}
              className="rounded border border-brand-teal px-1.5 py-0.5 text-xs font-medium text-brand-teal hover:bg-brand-teal/10 disabled:opacity-50"
            >
              Add
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** A removable person chip (used in the add-phase row). */
function PersonChip({
  name,
  onRemove,
}: {
  name: string;
  onRemove: () => void;
}) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-accent/50 px-2 py-0.5 text-[11px] text-foreground">
      {name}
      <button
        type="button"
        onClick={onRemove}
        className="text-muted-foreground hover:text-variance-negative"
        aria-label={`Remove ${name}`}
      >
        <X className="h-2.5 w-2.5" />
      </button>
    </span>
  );
}

function ProjectEditor({
  editor,
  setEditor,
  onSave,
  onDelete,
  onArchive,
  canDelete,
  saving,
  msg,
  team,
  reloadProjects,
}: {
  editor: Editor;
  setEditor: (e: Editor | null) => void;
  onSave: () => void;
  onDelete: (id: string) => void;
  onArchive: (id: string) => void;
  canDelete: boolean;
  saving: boolean;
  msg: { ok: boolean; text: string } | null;
  team: MarketingTeamMember[];
  reloadProjects: () => void | Promise<void>;
}) {
  const set = (patch: Partial<Editor>) => setEditor({ ...editor, ...patch });

  const projectId = editor.id;
  const [tasks, setTasks] = useState<ProjectTaskRow[]>([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newAssignees, setNewAssignees] = useState<string[]>([]);
  const [newDue, setNewDue] = useState("");
  const [taskBusy, setTaskBusy] = useState(false);
  /** Which phase's people picker is open (per-row inline edit). */
  const [editingPeopleFor, setEditingPeopleFor] = useState<string | null>(null);
  const [peopleErr, setPeopleErr] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    if (!projectId) return;
    setTasksLoading(true);
    const r = await listProjectTasksAction(projectId);
    setTasks(r.ok ? (r.tasks ?? []) : []);
    setTasksLoading(false);
  }, [projectId]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  async function afterTaskChange() {
    await loadTasks();
    await reloadProjects();
  }
  function addTask() {
    if (!projectId || !newTitle.trim()) return;
    setTaskBusy(true);
    void (async () => {
      try {
        const r = await createProjectTaskAction({
          projectId,
          title: newTitle,
          assignees: newAssignees,
          due: newDue || null,
        });
        if (r.ok) {
          setNewTitle("");
          setNewAssignees([]);
          setNewDue("");
          await afterTaskChange();
        }
      } finally {
        setTaskBusy(false);
      }
    })();
  }
  function toggleTask(id: string, done: boolean) {
    setTaskBusy(true);
    void (async () => {
      try {
        await toggleProjectTaskAction({ id, done });
        await afterTaskChange();
      } finally {
        setTaskBusy(false);
      }
    })();
  }
  function removeTask(id: string) {
    setTaskBusy(true);
    void (async () => {
      try {
        await deleteProjectTaskAction(id);
        await afterTaskChange();
      } finally {
        setTaskBusy(false);
      }
    })();
  }
  /**
   * Set the people on a phase. Updates the row optimistically so the picker
   * feels instant, then persists; on failure it reverts to the last-known rows
   * and surfaces the error (same pattern as the other task mutations, which all
   * reconcile with the server rather than fire-and-forget).
   */
  function setTaskPeople(id: string, assignees: string[]) {
    setPeopleErr(null);
    const prev = tasks;
    setTasks((cur) => cur.map((t) => (t.id === id ? { ...t, assignees } : t)));
    void (async () => {
      const r = await setProjectTaskAssigneesAction({ id, assignees });
      if (!r.ok) {
        setTasks(prev);
        setPeopleErr(r.message ?? "Could not save the people on that phase.");
      }
    })();
  }
  const today = todayYmd();
  const timeline = buildTimeline(
    tasks.map((t) => ({
      id: t.id,
      title: t.title,
      due: t.due,
      done: t.done,
      assignees: t.assignees,
    })),
    today,
  );
  const autoPct = timeline.donePct;

  const [notifying, setNotifying] = useState(false);
  const [notifyMsg, setNotifyMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  function notifyOwner() {
    if (!projectId) return;
    setNotifying(true);
    setNotifyMsg(null);
    void (async () => {
      try {
        const r = await notifyProjectOwnerAction(projectId);
        setNotifyMsg({
          ok: r.ok,
          text: r.message ?? (r.ok ? "Sent." : "Could not send."),
        });
      } finally {
        setNotifying(false);
      }
    })();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={() => !saving && setEditor(null)}
    >
      <div
        className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-card border border-border bg-card p-5 shadow-soft"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground">
            {editor.id ? "Edit project" : "New project"}
          </h3>
          <button
            type="button"
            onClick={() => setEditor(null)}
            className="rounded p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-3">
          <Field label="Project name">
            <input
              value={editor.name}
              onChange={(e) => set({ name: e.target.value })}
              placeholder="e.g. NYE Gala Campaign — BKDS"
              autoFocus
              className={inputClass}
            />
          </Field>
          <Field label="Owner">
            <input
              value={editor.owner ?? ""}
              onChange={(e) => set({ owner: e.target.value })}
              placeholder="Agnes"
              className={inputClass}
            />
          </Field>
          <Field label="Units">
            <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 rounded-md border border-glass-border p-2 sm:grid-cols-3">
              {[
                ...PROJECT_UNITS,
                ...editor.units.filter(
                  (u) => !(PROJECT_UNITS as readonly string[]).includes(u),
                ),
              ].map((u) => (
                <label
                  key={u}
                  className="flex items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-accent/40"
                >
                  <input
                    type="checkbox"
                    checked={editor.units.includes(u)}
                    onChange={(e) =>
                      set({
                        units: e.target.checked
                          ? [...editor.units, u]
                          : editor.units.filter((x) => x !== u),
                      })
                    }
                    className="h-3.5 w-3.5 accent-brand-teal"
                  />
                  <span className="truncate text-foreground">{u}</span>
                </label>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Pick one or more — a project can serve several units. The first
              ticked is the primary (used for grouping).
            </p>
          </Field>
          <Field label="Assigned team">
            {team.length === 0 ? (
              <p className="rounded-md border border-dashed border-glass-border px-3 py-2 text-xs text-muted-foreground">
                No Marketing OS users yet. Add people under Admin → Users (give
                them Marketing OS access) and they&apos;ll appear here to
                assign.
              </p>
            ) : (
              <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border border-glass-border p-2">
                {team.map((m) => {
                  const checked = editor.assigneeIds.includes(m.id);
                  return (
                    <label
                      key={m.id}
                      className="flex items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-accent/40"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          set({
                            assigneeIds: e.target.checked
                              ? [...editor.assigneeIds, m.id]
                              : editor.assigneeIds.filter((x) => x !== m.id),
                          })
                        }
                        className="h-3.5 w-3.5 accent-brand-teal"
                      />
                      <span className="text-foreground">{m.name}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {m.email}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
            <p className="mt-1 text-[11px] text-muted-foreground">
              Ticked people get an email about the project when you save
              {editor.id ? " (newly-added only)" : ""}.
            </p>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Priority">
              <select
                value={editor.priority}
                onChange={(e) =>
                  set({ priority: e.target.value as MarketingProjectPriority })
                }
                className={inputClass}
              >
                {MARKETING_PROJECT_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {priorityMeta(p).label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Status">
              <select
                value={editor.status}
                onChange={(e) =>
                  set({ status: e.target.value as MarketingProjectStatus })
                }
                className={inputClass}
              >
                {MARKETING_PROJECT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {statusMeta(s).label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Stage">
              <select
                value={editor.stage}
                onChange={(e) => set({ stage: e.target.value })}
                className={inputClass}
              >
                {editor.stage &&
                  !(PROJECT_STAGES as readonly string[]).includes(
                    editor.stage,
                  ) && <option value={editor.stage}>{editor.stage}</option>}
                {PROJECT_STAGES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Due date">
              <input
                type="date"
                value={editor.due}
                onChange={(e) => set({ due: e.target.value })}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">
                Progress —{" "}
                {editor.autoProgress && projectId ? autoPct : editor.progress}%
              </span>
              {projectId && (
                <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={editor.autoProgress}
                    onChange={(e) => set({ autoProgress: e.target.checked })}
                    className="accent-brand-teal"
                  />
                  Auto from timeline
                </label>
              )}
            </div>
            {editor.autoProgress && projectId ? (
              <div className="h-2 overflow-hidden rounded-full bg-secondary/50">
                <div
                  className={cn("h-full rounded-full", progressColor(autoPct))}
                  style={{ width: `${autoPct}%` }}
                />
              </div>
            ) : (
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={editor.progress}
                onChange={(e) => set({ progress: Number(e.target.value) })}
                className="w-full accent-brand-teal"
              />
            )}
          </div>
          <Field label="Notes (optional)">
            <textarea
              value={editor.notes ?? ""}
              onChange={(e) => set({ notes: e.target.value })}
              rows={2}
              className={inputClass}
            />
          </Field>

          {projectId ? (
            <div className="rounded-md border border-border p-3">
              <p className="mb-1 text-xs font-semibold text-foreground">
                Timeline{" "}
                {tasks.length > 0 && (
                  <span className="font-normal text-muted-foreground">
                    ({tasks.filter((t) => t.done).length}/{tasks.length} ·{" "}
                    {autoPct}%)
                  </span>
                )}
              </p>
              <p className="mb-2 text-[11px] text-muted-foreground">
                Add each phase (Planning, Design, Publish…) with a deadline.
                Ticking one advances progress — turn on &ldquo;Auto from
                timeline&rdquo; above to let it drive the %.
              </p>
              {tasks.length > 0 && (
                <div className="mb-3">
                  <TimelineBar summary={timeline} />
                </div>
              )}
              {tasksLoading ? (
                <p className="text-xs text-muted-foreground">Loading…</p>
              ) : (
                <ul className="space-y-1.5">
                  {tasks.map((t) => (
                    <li key={t.id}>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleTask(t.id, !t.done)}
                          disabled={taskBusy}
                          className="shrink-0 text-brand-teal disabled:opacity-50"
                          aria-label={t.done ? "Mark not done" : "Mark done"}
                        >
                          {t.done ? (
                            <CheckSquare className="h-4 w-4" />
                          ) : (
                            <Square className="h-4 w-4 text-muted-foreground" />
                          )}
                        </button>
                        <span
                          className={cn(
                            "min-w-0 flex-1 truncate text-sm",
                            t.done
                              ? "text-muted-foreground line-through"
                              : "text-foreground",
                          )}
                        >
                          {t.title}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingPeopleFor((cur) =>
                              cur === t.id ? null : t.id,
                            )
                          }
                          className="inline-flex max-w-[11rem] shrink-0 items-center gap-1 rounded px-1 py-0.5 text-[11px] text-muted-foreground hover:bg-accent/40 hover:text-foreground"
                          title="Assign people in charge"
                        >
                          <Users className="h-3 w-3 shrink-0" />
                          <span className="truncate">
                            {t.assignees.length > 0
                              ? t.assignees.join(", ")
                              : "Assign"}
                          </span>
                        </button>
                        {t.due && (
                          <span
                            className={cn(
                              "shrink-0 text-[11px] tabular-nums",
                              !t.done && t.due < today
                                ? "font-medium text-variance-negative"
                                : "text-muted-foreground",
                            )}
                          >
                            {fmtDue(t.due)}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => removeTask(t.id)}
                          disabled={taskBusy}
                          className="shrink-0 rounded p-0.5 text-variance-negative hover:bg-variance-negative/10 disabled:opacity-50"
                          aria-label="Delete task"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                      {editingPeopleFor === t.id && (
                        <div className="mt-1.5 pl-6">
                          <PeoplePicker
                            team={team}
                            value={t.assignees}
                            onChange={(names) => setTaskPeople(t.id, names)}
                            autoOpen
                          />
                        </div>
                      )}
                    </li>
                  ))}
                  {tasks.length === 0 && (
                    <li className="text-xs text-muted-foreground">
                      No phases yet — add the first one below.
                    </li>
                  )}
                </ul>
              )}
              <div className="mt-2 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addTask();
                      }
                    }}
                    placeholder="Add a phase… (e.g. Planning)"
                    className="min-w-0 flex-1 rounded-md border border-border bg-card px-2 py-1 text-xs text-foreground placeholder:text-muted-foreground focus:border-brand-teal focus:outline-none"
                  />
                  <input
                    type="date"
                    value={newDue}
                    onChange={(e) => setNewDue(e.target.value)}
                    className="rounded-md border border-border bg-card px-2 py-1 text-xs text-foreground focus:border-brand-teal focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addTask}
                    disabled={taskBusy || !newTitle.trim()}
                    className="rounded-md border border-brand-teal px-2 py-1 text-xs font-medium text-brand-teal hover:bg-brand-teal/10 disabled:opacity-50"
                  >
                    Add
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-muted-foreground">
                    People in charge:
                  </span>
                  {newAssignees.length === 0 && (
                    <span className="text-[11px] text-muted-foreground">
                      none yet
                    </span>
                  )}
                  {newAssignees.map((name) => (
                    <PersonChip
                      key={name}
                      name={name}
                      onRemove={() =>
                        setNewAssignees((prev) =>
                          prev.filter((n) => !sameName(n, name)),
                        )
                      }
                    />
                  ))}
                  <PeoplePicker
                    team={team}
                    value={newAssignees}
                    onChange={setNewAssignees}
                  />
                </div>
              </div>
              {peopleErr && (
                <p className="mt-2 text-[11px] text-variance-negative">
                  {peopleErr}
                </p>
              )}
            </div>
          ) : (
            <p className="rounded-md border border-dashed border-border px-3 py-2 text-[11px] text-muted-foreground">
              Save the project first to add its timeline, conversation and
              attachments.
            </p>
          )}

          {projectId && <ProjectThread projectId={projectId} />}
          {msg && !msg.ok && (
            <p className="text-xs text-variance-negative">{msg.text}</p>
          )}
          {notifyMsg && (
            <p
              className={cn(
                "text-xs",
                notifyMsg.ok
                  ? "text-variance-positive"
                  : "text-variance-negative",
              )}
            >
              {notifyMsg.text}
            </p>
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onSave}
            disabled={saving || !editor.name.trim()}
            className="rounded-md bg-brand-gold px-4 py-2 text-sm font-medium text-brand-teal hover:bg-brand-gold/90 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save"}
          </button>
          {editor.id && editor.owner?.trim() && (
            <button
              type="button"
              onClick={notifyOwner}
              disabled={notifying}
              title={`Email ${editor.owner} the current status`}
              className="inline-flex items-center gap-1 rounded-md border border-brand-teal px-3 py-2 text-sm font-medium text-brand-teal hover:bg-brand-teal/10 disabled:opacity-50"
            >
              <Mail className="h-3.5 w-3.5" />{" "}
              {notifying ? "Sending…" : "Notify owner"}
            </button>
          )}
          {editor.id && (
            <button
              type="button"
              onClick={() => onArchive(editor.id!)}
              disabled={saving}
              className="inline-flex items-center gap-1 rounded-md border border-glass-border px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
            >
              <Archive className="h-3.5 w-3.5" /> Archive
            </button>
          )}
          {editor.id && canDelete && (
            <button
              type="button"
              onClick={() => onDelete(editor.id!)}
              disabled={saving}
              className="inline-flex items-center gap-1 rounded-md border border-variance-negative/40 px-3 py-2 text-sm font-medium text-variance-negative hover:bg-variance-negative/10 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </button>
          )}
          <button
            type="button"
            onClick={() => setEditor(null)}
            disabled={saving}
            className="ml-auto text-sm text-muted-foreground hover:text-foreground"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

// ── AI import panel ──────────────────────────────────────────────────────────

function ImportPanel({
  text,
  onText,
  image,
  onImage,
  onRead,
  onAdd,
  onClose,
  busy,
  preview,
  msg,
}: {
  text: string;
  onText: (v: string) => void;
  image: UploadImage;
  onImage: (v: UploadImage) => void;
  onRead: () => void;
  onAdd: () => void;
  onClose: () => void;
  busy: null | "read" | "add";
  preview: ProjectDraft[] | null;
  msg: { ok: boolean; text: string } | null;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={() => !busy && onClose()}
    >
      <div
        className="w-full max-w-lg rounded-card border border-border bg-card p-5 shadow-soft"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground">
            Import projects with AI
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mb-3 text-xs text-muted-foreground">
          Paste a project list (one per line — name, owner, priority, stage,
          status, due) or attach a screenshot, then read with AI. Review
          everything before it&rsquo;s added.
        </p>
        <UploadControls
          compact
          placeholder={
            "e.g.\nNYE Gala Campaign — Agnes — High — Design — on track — 20 Dec\nMudara Spa Reset — Dewi — High — Live — 80% — 10 Dec"
          }
          text={text}
          onText={onText}
          image={image}
          onImage={onImage}
          onCompile={onRead}
          working={busy === "read"}
          disabled={busy !== null}
        />
        {msg && (
          <p
            className={cn(
              "mt-2 text-xs",
              msg.ok ? "text-variance-positive" : "text-variance-negative",
            )}
          >
            {msg.text}
          </p>
        )}
        {preview && preview.length > 0 && (
          <div className="mt-3 max-h-56 overflow-y-auto rounded-md border border-border">
            <table className="w-full text-xs">
              <tbody>
                {preview.map((p, i) => (
                  <tr
                    key={i}
                    className="border-b border-border/60 last:border-0"
                  >
                    <td className="px-2 py-1.5 text-foreground">{p.name}</td>
                    <td className="px-2 py-1.5">
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                          statusMeta(p.status).chip,
                        )}
                      >
                        {statusMeta(p.status).label}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-muted-foreground">
                      {p.owner ?? ""}
                    </td>
                    <td className="px-2 py-1.5 tabular-nums text-muted-foreground">
                      {fmtDue(p.due)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={onAdd}
            disabled={busy !== null || !preview || preview.length === 0}
            className="rounded-md bg-brand-gold px-4 py-2 text-sm font-medium text-brand-teal hover:bg-brand-gold/90 disabled:opacity-50"
          >
            {busy === "add"
              ? "Adding…"
              : preview
                ? `Add ${preview.length} project(s)`
                : "Add projects"}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={busy !== null}
            className="ml-auto text-sm text-muted-foreground hover:text-foreground"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
