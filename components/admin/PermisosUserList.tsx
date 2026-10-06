"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { UserCircle, Search, ShieldCheck, ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/Card";

interface ListUser {
  id: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
}

const ROLE_LABELS: Record<string, string> = {
  MASTER: "Master",
  ADMIN: "Admin",
  ASSESSOR: "Assessor",
  COLLABORADOR: "Col·laborador",
};

export function PermisosUserList({
  users,
  currentUserId,
}: {
  users: ListUser[];
  currentUserId: string;
}) {
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
    );
  }, [users, search]);

  return (
    <div className="space-y-12">
      <div className="relative">
        <Search size={14} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cerca usuari per nom o email..."
          className="w-full pl-32 pr-12 py-8 bg-background border border-border rounded-card text-[13px] outline-none focus:border-text-primary"
        />
      </div>

      <div className="space-y-6">
        {filtered.length === 0 && (
          <p className="text-[13px] text-text-tertiary italic">Cap usuari coincideix amb la cerca.</p>
        )}
        {filtered.map((user) => {
          const isAdmin = user.role === "ADMIN" || user.role === "MASTER";
          const isMe = user.id === currentUserId;
          const restrictable = !isAdmin;

          const content = (
            <div className="flex items-center justify-between gap-12">
              <div className="flex items-center gap-12 min-w-0">
                <div className="w-[36px] h-[36px] rounded-full bg-background border border-border flex items-center justify-center shrink-0">
                  <UserCircle size={20} className={user.active ? "text-text-tertiary" : "text-red-400"} />
                </div>
                <div className="min-w-0 text-left">
                  <p className="text-[14px] font-medium text-text-primary truncate">
                    {user.name}
                    {isMe && <span className="ml-8 text-[11px] text-text-tertiary font-normal">(tu)</span>}
                    {!user.active && <span className="ml-8 text-[11px] text-red-500 font-normal">Bloquejat</span>}
                  </p>
                  <p className="text-[12px] text-text-tertiary truncate">{user.email}</p>
                </div>
              </div>
              <div className="flex items-center gap-8 shrink-0">
                <span
                  className={`text-[11px] font-semibold px-8 py-2 rounded-pill border ${
                    isAdmin ? "border-text-primary text-text-primary" : "border-border text-text-tertiary"
                  }`}
                >
                  {ROLE_LABELS[user.role] ?? user.role}
                </span>
                {restrictable ? (
                  <ChevronRight size={15} className="text-text-tertiary" />
                ) : (
                  <span className="flex items-center gap-4 text-[11px] text-text-tertiary" title="Els administradors tenen accés total">
                    <ShieldCheck size={12} /> Accés total
                  </span>
                )}
              </div>
            </div>
          );

          return restrictable ? (
            <Link key={user.id} href={`/admin/permisos/${user.id}`} className="block">
              <Card className={`transition-colors hover:border-text-tertiary ${!user.active ? "opacity-60" : ""}`}>
                {content}
              </Card>
            </Link>
          ) : (
            <Card key={user.id} className="opacity-70">{content}</Card>
          );
        })}
      </div>
    </div>
  );
}
