"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Role = "ADMIN" | "EDITOR" | "VIEWER";

interface Row {
  id: string;
  name: string | null;
  email: string | null;
  role: Role;
  assignedProperties: string[];
  canManageQr: boolean;
  canAccessMarketingOs: boolean;
}

const ROLES: Role[] = ["ADMIN", "EDITOR", "VIEWER"];

export function UsersManager({
  users,
  properties,
}: {
  users: Row[];
  properties: string[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // create form
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("VIEWER");
  const [assigned, setAssigned] = useState<Set<string>>(new Set());
  const [canQr, setCanQr] = useState(false);
  const [canMos, setCanMos] = useState(false);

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
      password,
      role,
      assignedProperties: [...assigned],
      canManageQr: canQr,
      canAccessMarketingOs: canMos,
    });
    if (ok) {
      setEmail("");
      setName("");
      setPassword("");
      setRole("VIEWER");
      setAssigned(new Set());
      setCanQr(false);
      setCanMos(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* existing users */}
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-border bg-secondary/40 text-xs font-medium text-muted-foreground">
              <th className="px-3 py-2 text-left">User</th>
              <th className="px-3 py-2 text-left">Role</th>
              <th className="px-3 py-2 text-left">
                Assigned properties (EDITOR)
              </th>
              <th className="px-3 py-2 text-left">QR access</th>
              <th className="px-3 py-2 text-left">Marketing OS</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <UserRow
                key={u.id}
                user={u}
                properties={properties}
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
                  onChange={() =>
                    setAssigned((prev) => {
                      const n = new Set(prev);
                      if (n.has(code)) n.delete(code);
                      else n.add(code);
                      return n;
                    })
                  }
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
            Grant Marketing OS access
          </label>
        </div>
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
  onSave,
  onResetPassword,
  busy,
}: {
  user: Row;
  properties: string[];
  onSave: (patch: {
    role: Role;
    assignedProperties: string[];
    canManageQr: boolean;
    canAccessMarketingOs: boolean;
  }) => void;
  onResetPassword: (password: string) => Promise<boolean>;
  busy: boolean;
}) {
  const [role, setRole] = useState<Role>(user.role);
  const [assigned, setAssigned] = useState<Set<string>>(
    new Set(user.assignedProperties),
  );
  const [qr, setQr] = useState<boolean>(user.canManageQr);
  const [mos, setMos] = useState<boolean>(user.canAccessMarketingOs);
  const dirty =
    role !== user.role ||
    qr !== user.canManageQr ||
    mos !== user.canAccessMarketingOs ||
    [...assigned].sort().join() !== [...user.assignedProperties].sort().join();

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

  return (
    <tr className="border-b border-border/60 align-top">
      <td className="px-3 py-2">
        <p className="font-medium text-foreground">{user.name ?? user.email}</p>
        <p className="text-xs text-muted-foreground">{user.email}</p>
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
                  onChange={() =>
                    setAssigned((prev) => {
                      const n = new Set(prev);
                      if (n.has(code)) n.delete(code);
                      else n.add(code);
                      return n;
                    })
                  }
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
      <td className="px-3 py-2">
        <label className="flex items-center gap-1.5 text-xs">
          <input
            type="checkbox"
            checked={role === "ADMIN" ? true : mos}
            disabled={role === "ADMIN"}
            onChange={() => setMos((v) => !v)}
          />
          {role === "ADMIN" ? (
            <span className="text-muted-foreground">always</span>
          ) : (
            "Allow"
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
                canManageQr: qr,
                canAccessMarketingOs: mos,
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
