"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Role = "ADMIN" | "EDITOR" | "VIEWER";
type Section = { key: string; label: string };

interface Row {
  id: string;
  name: string | null;
  email: string | null;
  whatsapp: string | null;
  role: Role;
  assignedProperties: string[];
  canManageQr: boolean;
  canAccessMarketingOs: boolean;
  canDeleteProjects: boolean;
  marketingOsSections: string[];
}

const ROLES: Role[] = ["ADMIN", "EDITOR", "VIEWER"];

function toggle(set: Set<string>, key: string): Set<string> {
  const n = new Set(set);
  if (n.has(key)) n.delete(key);
  else n.add(key);
  return n;
}

/** A compact row of Marketing OS section checkboxes ("none ticked = all"). */
function SectionPicker({
  sections,
  selected,
  onToggle,
  size = "sm",
}: {
  sections: Section[];
  selected: Set<string>;
  onToggle: (key: string) => void;
  size?: "sm" | "xs";
}) {
  return (
    <div className="mt-1.5">
      <div
        className={cn(
          "flex flex-wrap gap-x-3 gap-y-1",
          size === "xs" ? "text-xs" : "text-sm",
        )}
      >
        {sections.map((s) => (
          <label key={s.key} className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={selected.has(s.key)}
              onChange={() => onToggle(s.key)}
            />
            {s.label}
          </label>
        ))}
      </div>
      <p className="mt-0.5 text-[11px] text-muted-foreground">
        None ticked = all sections.
      </p>
    </div>
  );
}

export function UsersManager({
  users,
  properties,
  sections,
}: {
  users: Row[];
  properties: string[];
  sections: Section[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // create form
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [waNumber, setWaNumber] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("VIEWER");
  const [assigned, setAssigned] = useState<Set<string>>(new Set());
  const [canQr, setCanQr] = useState(false);
  const [canMos, setCanMos] = useState(false);
  const [canDel, setCanDel] = useState(false);
  const [mosSecs, setMosSecs] = useState<Set<string>>(new Set());

  async function api(method: string, body: unknown) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/users", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "Request failed.");
        return false;
      }
      router.refresh();
      return true;
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    const ok = await api("POST", {
      email,
      name,
      whatsapp: waNumber,
      password,
      role,
      assignedProperties: [...assigned],
      canManageQr: canQr,
      canAccessMarketingOs: canMos,
      canDeleteProjects: canDel,
      marketingOsSections: canMos ? [...mosSecs] : [],
    });
    if (ok) {
      setEmail("");
      setName("");
      setWaNumber("");
      setPassword("");
      setRole("VIEWER");
      setAssigned(new Set());
      setCanQr(false);
      setCanMos(false);
      setCanDel(false);
      setMosSecs(new Set());
    }
  }

  return (
    <div className="space-y-6">
      {/* existing users */}
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-border bg-secondary/40 text-xs font-medium text-muted-foreground">
              <th className="px-3 py-2 text-left">User</th>
              <th className="px-3 py-2 text-left">Role</th>
              <th className="px-3 py-2 text-left">
                Assigned properties (EDITOR)
              </th>
              <th className="px-3 py-2 text-left">QR access</th>
              <th className="px-3 py-2 text-left">
                Marketing Project Board &amp; sections
              </th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <UserRow
                key={u.id}
                user={u}
                properties={properties}
                sections={sections}
                onSave={(patch) => api("PATCH", { id: u.id, ...patch })}
                onResetPassword={(password) =>
                  api("PATCH", { id: u.id, password })
                }
                busy={busy}
              />
            ))}
          </tbody>
        </table>
      </div>

      {/* create user */}
      <div className="rounded-lg border border-border p-4">
        <p className="mb-3 text-sm font-semibold text-foreground">Add a user</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            placeholder="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="rounded-md border border-border bg-background px-3 py-2 text-sm"
          />
          <input
            placeholder="Name (optional)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-md border border-border bg-background px-3 py-2 text-sm"
          />
          <input
            placeholder="WhatsApp (optional, e.g. +6281234567890)"
            value={waNumber}
            onChange={(e) => setWaNumber(e.target.value)}
            className="rounded-md border border-border bg-background px-3 py-2 text-sm"
          />
          <input
            placeholder="Temporary password (≥ 8 chars)"
            type="text"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="rounded-md border border-border bg-background px-3 py-2 text-sm"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
            className="rounded-md border border-border bg-background px-3 py-2 text-sm"
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        {role === "EDITOR" && (
          <div className="mt-3 flex flex-wrap gap-3">
            {properties.map((code) => (
              <label key={code} className="flex items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  checked={assigned.has(code)}
                  onChange={() => setAssigned((prev) => toggle(prev, code))}
                />
                {code}
              </label>
            ))}
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-4">
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              checked={canQr}
              onChange={() => setCanQr((v) => !v)}
            />
            Grant QR Codes access
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              checked={canMos}
              onChange={() => setCanMos((v) => !v)}
            />
            Grant Marketing Project Board access
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              checked={canDel}
              onChange={() => setCanDel((v) => !v)}
            />
            Can delete projects
          </label>
        </div>
        {canMos && role !== "ADMIN" && (
          <div className="mt-2">
            <p className="text-xs font-medium text-muted-foreground">
              Marketing Project Board sections this user can open:
            </p>
            <SectionPicker
              sections={sections}
              selected={mosSecs}
              onToggle={(k) => setMosSecs((prev) => toggle(prev, k))}
            />
          </div>
        )}
        {error && (
          <p className="mt-3 text-sm text-variance-negative">{error}</p>
        )}
        <Button className="mt-3" size="sm" onClick={create} disabled={busy}>
          {busy ? "Saving…" : "Create user"}
        </Button>
      </div>
    </div>
  );
}

function UserRow({
  user,
  properties,
  sections,
  onSave,
  onResetPassword,
  busy,
}: {
  user: Row;
  properties: string[];
  sections: Section[];
  onSave: (patch: {
    role: Role;
    assignedProperties: string[];
    whatsapp: string | null;
    canManageQr: boolean;
    canAccessMarketingOs: boolean;
    canDeleteProjects: boolean;
    marketingOsSections: string[];
  }) => void;
  onResetPassword: (password: string) => Promise<boolean>;
  busy: boolean;
}) {
  const [role, setRole] = useState<Role>(user.role);
  const [assigned, setAssigned] = useState<Set<string>>(
    new Set(user.assignedProperties),
  );
  const [wa, setWa] = useState<string>(user.whatsapp ?? "");
  const [qr, setQr] = useState<boolean>(user.canManageQr);
  const [mos, setMos] = useState<boolean>(user.canAccessMarketingOs);
  const [del, setDel] = useState<boolean>(user.canDeleteProjects);
  const [secs, setSecs] = useState<Set<string>>(
    new Set(user.marketingOsSections),
  );

  const sameSet = (a: Set<string>, b: string[]) =>
    [...a].sort().join() === [...b].sort().join();
  const dirty =
    role !== user.role ||
    qr !== user.canManageQr ||
    mos !== user.canAccessMarketingOs ||
    del !== user.canDeleteProjects ||
    wa.trim() !== (user.whatsapp ?? "") ||
    !sameSet(assigned, user.assignedProperties) ||
    !sameSet(secs, user.marketingOsSections);

  const [pw, setPw] = useState("");
  const [pwDone, setPwDone] = useState(false);
  async function resetPw() {
    if (pw.length < 8) return;
    const ok = await onResetPassword(pw);
    if (ok) {
      setPw("");
      setPwDone(true);
    }
  }

  const mosOn = role === "ADMIN" || mos;

  return (
    <tr className="border-b border-border/60 align-top">
      <td className="px-3 py-2">
        <p className="font-medium text-foreground">{user.name ?? user.email}</p>
        <p className="text-xs text-muted-foreground">{user.email}</p>
        <input
          type="tel"
          value={wa}
          onChange={(e) => setWa(e.target.value)}
          placeholder="WhatsApp +62…"
          className="mt-1 w-44 rounded-md border border-border bg-background px-2 py-1 text-xs"
        />
      </td>
      <td className="px-3 py-2">
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as Role)}
          className="rounded-md border border-border bg-background px-2 py-1 text-sm"
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </td>
      <td className="px-3 py-2">
        {role === "EDITOR" ? (
          <div className="flex flex-wrap gap-2">
            {properties.map((code) => (
              <label key={code} className="flex items-center gap-1 text-xs">
                <input
                  type="checkbox"
                  checked={assigned.has(code)}
                  onChange={() => setAssigned((prev) => toggle(prev, code))}
                />
                {code}
              </label>
            ))}
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">
            {role === "ADMIN" ? "all properties" : "—"}
          </span>
        )}
      </td>
      <td className="px-3 py-2">
        <label className="flex items-center gap-1.5 text-xs">
          <input
            type="checkbox"
            checked={role === "ADMIN" ? true : qr}
            disabled={role === "ADMIN"}
            onChange={() => setQr((v) => !v)}
          />
          {role === "ADMIN" ? (
            <span className="text-muted-foreground">always</span>
          ) : (
            "Allow"
          )}
        </label>
      </td>
      <td className="min-w-[260px] px-3 py-2">
        <label className="flex items-center gap-1.5 text-xs">
          <input
            type="checkbox"
            checked={role === "ADMIN" ? true : mos}
            disabled={role === "ADMIN"}
            onChange={() => setMos((v) => !v)}
          />
          {role === "ADMIN" ? (
            <span className="text-muted-foreground">always (all sections)</span>
          ) : (
            "Allow Marketing Project Board"
          )}
        </label>
        {mosOn && role !== "ADMIN" && (
          <SectionPicker
            size="xs"
            sections={sections}
            selected={secs}
            onToggle={(k) => setSecs((prev) => toggle(prev, k))}
          />
        )}
        <label className="mt-2 flex items-center gap-1.5 text-sm">
          <input
            type="checkbox"
            checked={role === "ADMIN" ? true : del}
            disabled={role === "ADMIN"}
            onChange={() => setDel((v) => !v)}
          />
          {role === "ADMIN" ? (
            <span className="text-muted-foreground">can delete (admin)</span>
          ) : (
            "Can delete projects"
          )}
        </label>
      </td>
      <td className="px-3 py-2">
        <div className="flex flex-col items-stretch gap-2 sm:items-end">
          <Button
            size="sm"
            variant="outline"
            className={cn(!dirty && "opacity-50")}
            disabled={!dirty || busy}
            onClick={() =>
              onSave({
                role,
                assignedProperties: [...assigned],
                whatsapp: wa.trim() || null,
                canManageQr: qr,
                canAccessMarketingOs: mos,
                canDeleteProjects: del,
                marketingOsSections: mos ? [...secs] : [],
              })
            }
          >
            Save
          </Button>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={pw}
              onChange={(e) => {
                setPw(e.target.value);
                setPwDone(false);
              }}
              placeholder="New password (≥ 8)"
              className="w-40 rounded-md border border-border bg-background px-2 py-1 text-xs"
            />
            <Button
              size="sm"
              variant="ghost"
              disabled={pw.length < 8 || busy}
              onClick={resetPw}
            >
              {pwDone ? "✓ Set" : "Set password"}
            </Button>
          </div>
        </div>
      </td>
    </tr>
  );
}
