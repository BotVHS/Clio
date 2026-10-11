"use client";

import { useState, useEffect, useCallback } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import {
  ExternalLink,
  FileText,
  Save,
  AlertCircle,
  CheckSquare,
  Square,
  Loader2,
  RefreshCw,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useParlamentPersons } from "@/lib/hooks";
import type {
  ParlamentPersonId,
  ParlamentIntervencio,
  ParlamentSearchResult,
  ParlamentPerson,
} from "@/lib/parlament";

// ─── Unique key per intervention ─────────────────────────────────────────────

function itemKey(item: ParlamentIntervencio): string {
  return `${item.expedient}|${item.data}|${item.actuacio}`;
}

// ─── Per-person data state ────────────────────────────────────────────────────

interface PersonState {
  items: ParlamentIntervencio[];
  loading: boolean;
  error: string | null;
  fetchedAt: string | null;
}

const EMPTY_PERSON_STATE: PersonState = {
  items: [],
  loading: false,
  error: null,
  fetchedAt: null,
};

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ParlamentPage() {
  const { data: sessionData } = useSession();
  const router = useRouter();
  const { success: toastSuccess, error: toastError } = useToast();
  const { data: parlamentPersons, isLoading: personsLoading } = useParlamentPersons();

  // Redirect non-admins (efecte; el retorn anticipat va després de tots els hooks)
  const noAdmin = !!sessionData && sessionData.user.role !== "ADMIN";
  useEffect(() => {
    if (noAdmin) router.replace("/");
  }, [noAdmin, router]);

  const [syncing, setSyncing] = useState(false);

  async function handleSyncAll() {
    setSyncing(true);
    try {
      const res = await fetch("/api/parlament/sync", {
        method: "POST",
        signal: AbortSignal.timeout(300_000), // 5 min max
      });
      const data = await res.json();
      if (!res.ok && res.status !== 207) {
        throw new Error(data.error || `Error ${res.status}`);
      }
      const totalFetched = Array.isArray(data)
        ? data.reduce((sum: number, r: { fetched: number }) => sum + r.fetched, 0)
        : 0;
      const totalFetchedComissio = Array.isArray(data)
        ? data.reduce((sum: number, r: { fetchedComissio: number }) => sum + r.fetchedComissio, 0)
        : 0;
      const totalCreated = Array.isArray(data)
        ? data.reduce((sum: number, r: { created: number }) => sum + r.created, 0)
        : 0;
      const totalUpdated = Array.isArray(data)
        ? data.reduce((sum: number, r: { updated: number }) => sum + r.updated, 0)
        : 0;
      const totalSkipped = Array.isArray(data)
        ? data.reduce((sum: number, r: { skipped: number }) => sum + r.skipped, 0)
        : 0;
      const totalErrors = Array.isArray(data)
        ? data.reduce((sum: number, r: { errors: number }) => sum + r.errors, 0)
        : 0;
      const parts = [];
      if (totalCreated > 0) parts.push(`${totalCreated} noves`);
      if (totalUpdated > 0) parts.push(`${totalUpdated} text extret`);
      if (totalSkipped > 0) parts.push(`${totalSkipped} ja existents`);
      const fetchInfo = `(${totalFetched} trobades, ${totalFetchedComissio} comissions)`;
      if (totalErrors > 0) {
        toastError(`${parts.join(", ")} · ${totalErrors} errors ${fetchInfo}`);
      } else {
        toastSuccess(`Sincronització completa: ${parts.join(", ") || "res de nou"} ${fetchInfo}`);
      }
      fetchPerson(activeTab);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error de sincronització");
    } finally {
      setSyncing(false);
    }
  }

  const [activeTab, setActiveTab] = useState<ParlamentPersonId>("");
  // Data per person
  const [personData, setPersonData] = useState<
    Record<ParlamentPersonId, PersonState>
  >({});

  // Selection — per person, set of keys
  const [selected, setSelected] = useState<
    Record<ParlamentPersonId, Set<string>>
  >({});

  // Saved keys (client-side tracking across all persons)
  const [savedKeys, setSavedKeys] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  // ── Fetch ──────────────────────────────────────────────────────────────────

  const fetchPerson = useCallback(
    async (personId: ParlamentPersonId) => {
      setPersonData((prev) => ({
        ...prev,
        [personId]: { ...prev[personId], loading: true, error: null },
      }));

      try {
        const res = await fetch(
          `/api/parlament/search?personId=${personId}`,
          { signal: AbortSignal.timeout(60_000) }
        );
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || `Error ${res.status}`);
        }
        const results: ParlamentSearchResult[] = await res.json();
        const result = results[0];

        setPersonData((prev) => ({
          ...prev,
          [personId]: {
            items: result?.items ?? [],
            loading: false,
            error: null,
            fetchedAt: result?.fetchedAt ?? new Date().toISOString(),
          },
        }));
        // Clear selection on refresh
        setSelected((prev) => ({ ...prev, [personId]: new Set() }));
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        setPersonData((prev) => ({
          ...prev,
          [personId]: {
            ...prev[personId],
            loading: false,
            error:
              err instanceof Error ? err.message : "Error de connexió",
          },
        }));
      }
    },
    []
  );

  // Initialize activeTab when persons load
  useEffect(() => {
    if (parlamentPersons && parlamentPersons.length > 0 && !activeTab) {
      const firstId = parlamentPersons[0].id;
      setActiveTab(firstId);
      setPersonData((prev) => {
        const next = { ...prev };
        parlamentPersons.forEach((p) => {
          if (!next[p.id]) next[p.id] = { ...EMPTY_PERSON_STATE };
        });
        return next;
      });
      setSelected((prev) => {
        const next = { ...prev };
        parlamentPersons.forEach((p) => {
          if (!next[p.id]) next[p.id] = new Set();
        });
        return next;
      });
    }
  }, [parlamentPersons, activeTab]);

  // Auto-fetch active tab if not loaded yet
  useEffect(() => {
    if (!activeTab) return;
    const state = personData[activeTab];
    if (!state) return;
    if (!state.loading && !state.fetchedAt && !state.error) {
      fetchPerson(activeTab);
    }
  }, [activeTab, personData, fetchPerson]);

  // ── Selection ──────────────────────────────────────────────────────────────

  function toggleRow(personId: ParlamentPersonId, key: string) {
    setSelected((prev) => {
      const next = new Set(prev[personId]);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return { ...prev, [personId]: next };
    });
  }

  function toggleAll(personId: ParlamentPersonId) {
    const items = personData[personId].items;
    const unsavedItems = items.filter((i) => !savedKeys.has(itemKey(i)));
    const cur = selected[personId];
    const allSelected = unsavedItems.every((i) => cur.has(itemKey(i)));

    setSelected((prev) => ({
      ...prev,
      [personId]: allSelected
        ? new Set()
        : new Set(unsavedItems.map(itemKey)),
    }));
  }

  // ── Save ───────────────────────────────────────────────────────────────────

  async function handleSave() {
    const keys = selected[activeTab];
    if (keys.size === 0) return;

    const items = personData[activeTab].items;
    const toSave = items.filter((i) => keys.has(itemKey(i)));

    setSaving(true);
    try {
      const res = await fetch("/api/parlament/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: toSave }),
      });

      const data = await res.json();
      if (!res.ok && res.status !== 207) {
        throw new Error(data.error || "Error desant");
      }

      // Mark as saved
      setSavedKeys((prev) => {
        const next = new Set(prev);
        toSave.forEach((i) => next.add(itemKey(i)));
        return next;
      });
      setSelected((prev) => ({ ...prev, [activeTab]: new Set() }));

      if (data.errors?.length > 0) {
        toastError(
          `${data.created} desades, ${data.skipped ?? 0} ja existents, ${data.errors.length} errors`
        );
      } else {
        toastSuccess(
          `${data.created} intervenció${data.created !== 1 ? "ns" : ""} desada${data.created !== 1 ? "s" : ""} a Clio${data.skipped ? ` (${data.skipped} ja existents)` : ""}`
        );
      }
    } catch (err) {
      toastError(
        err instanceof Error ? err.message : "Error desant intervencions"
      );
    } finally {
      setSaving(false);
    }
  }

  // ── Derived ────────────────────────────────────────────────────────────────

  const activeState = personData[activeTab] ?? EMPTY_PERSON_STATE;
  const activePerson = parlamentPersons?.find((p) => p.id === activeTab) ?? null;
  const activeSelected = selected[activeTab] ?? new Set<string>();
  const unsavedItems = activeState.items.filter(
    (i) => !savedKeys.has(itemKey(i))
  );
  const allSelected =
    unsavedItems.length > 0 &&
    unsavedItems.every((i) => activeSelected.has(itemKey(i)));

  const fetchedDate = activeState.fetchedAt
    ? new Date(activeState.fetchedAt).toLocaleTimeString("ca-ES", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  // ── Render ─────────────────────────────────────────────────────────────────

  if (noAdmin) return null;

  return (
    <div className="space-y-16">
      {/* Header */}
      <div className="flex items-start justify-between gap-16">
        <div>
          <h1 className="text-page-title">Intervencions al Parlament</h1>
          <p className="text-text-secondary text-[13px] mt-4">
            Intervencions publicades al Diari de Sessions del Parlament de
            Catalunya
          </p>
        </div>
        <div className="flex items-center gap-10 shrink-0">
          <Button
            size="sm"
            variant="secondary"
            onClick={handleSyncAll}
            loading={syncing}
            disabled={syncing}
            title="Recupera totes les intervencions de totes les persones i les desa automàticament a Clio"
          >
            <RefreshCw size={13} />
            Sincronitzar tot
          </Button>
          <a
            href="https://www.parlament.cat/ext/r/pcat_portal/siap-cerca/cerca-intervencions"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-6 text-[12px] text-text-tertiary hover:text-text-primary transition-colors"
          >
            <ExternalLink size={13} />
            parlament.cat
          </a>
        </div>
      </div>

      {/* Person tabs */}
      <div className="flex items-end gap-0 border-b border-border">
        {personsLoading ? (
          <div className="px-16 py-10 text-[13px] text-text-tertiary flex items-center gap-8">
            <Loader2 size={12} className="animate-spin" /> Carregant persones...
          </div>
        ) : (parlamentPersons ?? []).map((person) => {
          const state = personData[person.id] ?? EMPTY_PERSON_STATE;
          const isActive = activeTab === person.id;
          return (
            <button
              key={person.id}
              onClick={() => setActiveTab(person.id)}
              className={`px-16 py-10 text-[13px] font-medium transition-colors border-b-2 -mb-px ${
                isActive
                  ? "border-text-primary text-text-primary"
                  : "border-transparent text-text-tertiary hover:text-text-secondary"
              }`}
            >
              <span className="flex items-center gap-8">
                {person.nom}
                {state.loading && (
                  <Loader2 size={12} className="animate-spin text-text-tertiary" />
                )}
                {state.fetchedAt && !state.loading && (
                  <span className="text-[11px] font-normal text-text-tertiary">
                    {state.items.length}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* Content for active tab */}
      {activePerson && (
        <PersonPanel
          person={activePerson}
          state={activeState}
          selected={activeSelected}
          savedKeys={savedKeys}
          allSelected={allSelected}
          saving={saving}
          fetchedDate={fetchedDate}
          onRefresh={() => fetchPerson(activeTab)}
          onToggleRow={(key) => toggleRow(activeTab, key)}
          onToggleAll={() => toggleAll(activeTab)}
          onSave={handleSave}
        />
      )}
    </div>
  );
}

// ─── Person Panel ─────────────────────────────────────────────────────────────

function PersonPanel({
  state,
  selected,
  savedKeys,
  allSelected,
  saving,
  fetchedDate,
  onRefresh,
  onToggleRow,
  onToggleAll,
  onSave,
}: {
  person: ParlamentPerson;
  state: PersonState;
  selected: Set<string>;
  savedKeys: Set<string>;
  allSelected: boolean;
  saving: boolean;
  fetchedDate: string | null;
  onRefresh: () => void;
  onToggleRow: (key: string) => void;
  onToggleAll: () => void;
  onSave: () => void;
}) {
  const { loading, error, items } = state;
  const unsavedCount = items.filter((i) => !savedKeys.has(itemKey(i))).length;

  // ── Loading ────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="space-y-8">
        <div className="flex items-center gap-8 text-[13px] text-text-tertiary py-8">
          <Loader2 size={14} className="animate-spin" />
          Carregant intervencions des de parlament.cat...
        </div>
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div
            key={i}
            className="h-[52px] bg-surface border border-border rounded-card animate-pulse"
          />
        ))}
      </div>
    );
  }

  // ── Error ──────────────────────────────────────────────────────────────────

  if (error) {
    return (
      <div className="space-y-12">
        <div className="flex items-start gap-10 p-12 bg-red-50 border border-red-100 rounded-card text-[13px] text-red-600">
          <AlertCircle size={16} className="shrink-0 mt-[1px]" />
          <div>
            <p className="font-medium">Error de connexió</p>
            <p className="text-red-500 mt-2">{error}</p>
            <p className="text-red-400 mt-4 text-[12px]">
              Comprova que parlament.cat és accessible i torna-ho a intentar.
            </p>
          </div>
        </div>
        <Button size="sm" variant="secondary" onClick={onRefresh}>
          <RefreshCw size={13} />
          Tornar a intentar
        </Button>
      </div>
    );
  }

  // ── Empty (not fetched yet) ────────────────────────────────────────────────

  if (!state.fetchedAt) {
    return (
      <div className="flex items-center gap-8 text-[13px] text-text-tertiary py-8">
        <Loader2 size={14} className="animate-spin" />
        Iniciant càrrega...
      </div>
    );
  }

  // ── Results ────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-12">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-12 flex-wrap">
        <div className="flex items-center gap-12">
          <p className="text-[13px] text-text-secondary">
            {items.length === 0 ? (
              "Cap intervenció trobada"
            ) : (
              <>
                <span className="font-medium">{items.length}</span>{" "}
                intervenció{items.length !== 1 ? "ns" : ""}
                {savedKeys.size > 0 && unsavedCount < items.length && (
                  <span className="text-text-tertiary ml-6">
                    ({items.length - unsavedCount} ja desades)
                  </span>
                )}
              </>
            )}
          </p>
          {selected.size > 0 && (
            <span className="text-[12px] font-medium text-text-primary px-8 py-2 bg-surface border border-border rounded-pill">
              {selected.size} seleccionat{selected.size !== 1 ? "s" : ""}
            </span>
          )}
        </div>

        <div className="flex items-center gap-8">
          {selected.size > 0 && (
            <Button size="sm" onClick={onSave} loading={saving} disabled={saving}>
              <Save size={13} />
              Desar {selected.size} a Clio
            </Button>
          )}
          <button
            onClick={onRefresh}
            className="p-6 text-text-tertiary hover:text-text-primary transition-colors"
            title={fetchedDate ? `Última actualització: ${fetchedDate}` : "Actualitzar"}
          >
            <RefreshCw size={14} />
          </button>
          {fetchedDate && (
            <span className="text-[11px] text-text-tertiary">
              {fetchedDate}
            </span>
          )}
        </div>
      </div>

      {/* Table */}
      {items.length === 0 ? (
        <div className="py-24 text-center text-text-tertiary text-[13px] border border-border rounded-card">
          Cap intervenció trobada.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] border-collapse">
            <thead>
              <tr className="border-b border-border">
                <th className="py-8 pr-10 w-[28px]">
                  <button
                    onClick={onToggleAll}
                    className="text-text-tertiary hover:text-text-primary transition-colors"
                    title={allSelected ? "Deseleccionar tot" : "Seleccionar tot"}
                  >
                    {allSelected ? (
                      <CheckSquare size={15} className="text-text-primary" />
                    ) : (
                      <Square size={15} />
                    )}
                  </button>
                </th>
                {["Data", "Expedient", "Descripció", "Òrgan", "Actuació", "DSPC", "Doc"].map(
                  (h) => (
                    <th
                      key={h}
                      className="py-8 pr-12 text-left text-[11px] uppercase font-semibold text-text-tertiary whitespace-nowrap"
                    >
                      {h}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody>
              {items.map((item, idx) => {
                const key = itemKey(item);
                const isSaved = savedKeys.has(key);
                const isSelected = selected.has(key);
                return (
                  <ResultRow
                    key={`${key}-${idx}`}
                    item={item}
                    isSelected={isSelected}
                    isSaved={isSaved}
                    onToggle={() => !isSaved && onToggleRow(key)}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Result Row ───────────────────────────────────────────────────────────────

function ResultRow({
  item,
  isSelected,
  isSaved,
  onToggle,
}: {
  item: ParlamentIntervencio;
  isSelected: boolean;
  isSaved: boolean;
  onToggle: () => void;
}) {
  const isPle = /ple/i.test(item.organ);

  return (
    <tr
      className={`border-b border-border/60 transition-colors ${
        isSaved
          ? "opacity-50"
          : isSelected
            ? "bg-surface"
            : "hover:bg-surface/50 cursor-pointer"
      }`}
      onClick={isSaved ? undefined : onToggle}
    >
      {/* Checkbox / saved */}
      <td className="py-10 pr-10 align-top">
        <div onClick={(e) => e.stopPropagation()}>
          {isSaved ? (
            <Check size={15} className="text-green-500" />
          ) : (
            <button
              onClick={onToggle}
              className="text-text-tertiary hover:text-text-primary transition-colors"
            >
              {isSelected ? (
                <CheckSquare size={15} className="text-text-primary" />
              ) : (
                <Square size={15} />
              )}
            </button>
          )}
        </div>
      </td>

      {/* Data */}
      <td className="py-10 pr-12 align-top whitespace-nowrap text-text-secondary">
        {item.data}
      </td>

      {/* Expedient */}
      <td className="py-10 pr-12 align-top">
        {item.expedientUrl ? (
          <a
            href={item.expedientUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand hover:text-brand-hover hover:underline font-medium whitespace-nowrap"
            onClick={(e) => e.stopPropagation()}
          >
            {item.expedient}
          </a>
        ) : (
          <span className="text-brand font-medium whitespace-nowrap">
            {item.expedient}
          </span>
        )}
      </td>

      {/* Descripció */}
      <td className="py-10 pr-12 align-top max-w-[280px]">
        <p className="text-text-primary leading-relaxed line-clamp-2">
          {item.descripcio}
        </p>
      </td>

      {/* Òrgan */}
      <td className="py-10 pr-12 align-top">
        <span
          className={`text-[11px] font-medium px-6 py-2 rounded-pill whitespace-nowrap ${
            isPle
              ? "bg-blue-50 text-blue-700 border border-blue-100"
              : "bg-surface text-text-secondary border border-border"
          }`}
        >
          {item.organ}
        </span>
      </td>

      {/* Actuació */}
      <td className="py-10 pr-12 align-top text-text-secondary capitalize">
        {item.actuacio}
      </td>

      {/* DSPC */}
      <td className="py-10 pr-12 align-top">
        {item.dspc ? (
          <div className="space-y-1">
            <span className="whitespace-nowrap font-mono text-[12px] text-text-primary">
              {item.dspc}
            </span>
            {item.dspcStartPage &&
              item.dspcEndPage &&
              item.dspcStartPage !== item.dspcEndPage && (
                <span className="block text-[11px] text-text-tertiary">
                  pp.{item.dspcStartPage}–{item.dspcEndPage}
                </span>
              )}
          </div>
        ) : (
          <span className="text-text-tertiary">—</span>
        )}
      </td>

      {/* PDF */}
      <td className="py-10 align-top text-center">
        {item.pdfUrl ? (
          <a
            href={item.pdfUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={`Veure DSPC ${item.dspc}`}
            className="inline-flex items-center justify-center w-[28px] h-[28px] text-brand hover:text-brand-hover hover:bg-brand-light rounded-small transition-colors"
            onClick={(e) => e.stopPropagation()}
          >
            <FileText size={16} />
          </a>
        ) : (
          <span className="text-text-tertiary">—</span>
        )}
      </td>
    </tr>
  );
}
