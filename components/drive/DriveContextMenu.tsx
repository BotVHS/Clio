"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Download, Pencil, Trash2, Star, RefreshCw, Info, Share2, FolderInput, Palette, Copy, RotateCcw, CheckSquare, FolderOpen, Clapperboard, ListPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/Toast";
import { afegeixDriveAMitjans, esMitjaAltaveu, obreDriveAAltaveu, usePotAltaveuDrive } from "@/components/altaveu/mitjans/entradaDrive";
import { motion } from "framer-motion";
import type { DriveNode } from "./DriveCard";
import { DriveTypeTile } from "./DriveIcon";
import { pdfToolEntries, type PdfToolMode } from "./DrivePdfToolsDialog";

const FOLDER_COLORS = [
  { label: "Gris", value: null },
  { label: "Blau", value: "#3b82f6" },
  { label: "Verd", value: "#22c55e" },
  { label: "Groc", value: "#f59e0b" },
  { label: "Taronja", value: "#f97316" },
  { label: "Vermell", value: "#ef4444" },
  { label: "Lila", value: "#a855f7" },
  { label: "Rosa", value: "#ec4899" },
];

interface DriveContextMenuProps {
  node: DriveNode;
  x: number;
  y: number;
  onClose: () => void;
  onInfo?: () => void;
  /** Sense aquesta prop (p.ex. element de només lectura) no es mostra "Reanomenar" */
  onRename?: () => void;
  /** Sense aquesta prop no es mostra "Eliminar" */
  onDelete?: () => void;
  onToggleStar?: () => void;
  onShare?: () => void;
  onReprocessIA?: () => void;
  onMove?: () => void;
  onColorChange?: (id: string, color: string | null) => void;
  onDuplicate?: () => void;
  /** Si es passa, el menú entra en mode paperera: només Restaurar + Eliminar definitivament */
  onRestore?: () => void;
  /** Entra en mode selecció amb aquest element (mòbil) */
  onSelect?: () => void;
  /** Obre la carpeta que conté l'element (vista Recent) */
  onShowInFolder?: () => void;
  /** "sheet": full inferior a pantalla completa (mòbil, pulsació llarga) */
  variant?: "popover" | "sheet";
  /** Eines PDF (fitxers PDF o imatge): obre DrivePdfToolsDialog */
  onPdfTool?: (mode: PdfToolMode) => void;
}

export function DriveContextMenu({
  node,
  x,
  y,
  onClose,
  onInfo,
  onRename,
  onDelete,
  onToggleStar,
  onShare,
  onReprocessIA,
  onMove,
  onColorChange,
  onDuplicate,
  onRestore,
  onSelect,
  onShowInFolder,
  variant = "popover",
  onPdfTool,
}: DriveContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: y, left: x });
  const inTrash = !!onRestore;
  const isSheet = variant === "sheet";
  // Altaveu: vídeos, àudios i imatges (docs/altaveu/v2-pla.md §11.4)
  const router = useRouter();
  const { success: toastOk, error: toastError } = useToast();
  const potAltaveu = usePotAltaveuDrive() && esMitjaAltaveu(node);

  // Tanca amb clic fora, Esc, scroll o redimensionament
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    // Obrir el menú sobre un fitxer obre també el panell de detalls, que redistribueix la quadrícula
    // i pot provocar un "scroll" de disseny just després: aquests primers instants no tanquen el menú.
    const openedAt = performance.now();
    function handleScroll(e: Event) {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      if (performance.now() - openedAt < 400) return;
      onClose();
    }
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    // En mòbil, amagar la barra d'adreces redimensiona la finestra: el full inferior no es tanca
    if (!isSheet) window.addEventListener("resize", onClose);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
      if (!isSheet) window.removeEventListener("resize", onClose);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [onClose, isSheet]);

  // Ajusta la posició segons la mida real del menú perquè no surti de la pantalla
  // (també quan s'obre el selector de colors i el menú creix)
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || isSheet) return;
    const margin = 8;
    const { width, height } = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = x;
    let top = y;
    if (left + width > vw - margin) left = Math.max(margin, x - width);
    if (top + height > vh - margin) top = Math.max(margin, vh - height - margin);
    left = Math.max(margin, Math.min(left, vw - width - margin));
    setPos({ top, left });
  }, [x, y, showColorPicker, node.id, isSheet]);

  // Enfoca el primer element en obrir (navegació amb teclat)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      ref.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
  }, [node.id]);

  function handleMenuKeyDown(e: React.KeyboardEvent) {
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>("[role=menuitem], [data-color-swatch]") ?? []);
    if (!items.length) return;
    const idx = items.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (e.key === "ArrowDown") next = (idx + 1) % items.length;
    else if (e.key === "ArrowUp") next = (idx - 1 + items.length) % items.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    else if (e.key === "Tab") { e.preventDefault(); onClose(); return; }
    if (next >= 0) { e.preventDefault(); e.stopPropagation(); items[next].focus(); }
  }

  const style: React.CSSProperties = {
    position: "fixed",
    zIndex: 1000,
    top: pos.top,
    left: pos.left,
    maxHeight: "calc(100vh - 16px)",
    overflowY: "auto",
  };

  const iconSize = isSheet ? 20 : 16;

  type Item = {
    key: string;
    label: string;
    icon: React.ElementType;
    onClick: () => void;
    danger?: boolean;
    shortcut?: string;
    iconClass?: string;
    keepOpen?: boolean;
    expanded?: boolean;
  };

  function run(fn: () => void, keepOpen?: boolean) {
    fn();
    if (!keepOpen) onClose();
  }

  function renderItem(it: Item) {
    const Icon = it.icon;
    return (
      <button
        key={it.key}
        type="button"
        role="menuitem"
        aria-expanded={it.expanded}
        onClick={() => run(it.onClick, it.keepOpen)}
        className={`w-full flex items-center text-left transition-colors focus:outline-none ${
          isSheet ? "gap-16 px-20 min-h-[52px] text-[15px]" : "gap-12 px-12 min-h-[34px] text-[13px] mx-0"
        } ${
          it.danger
            ? "text-red-600 hover:bg-red-50 focus:bg-red-50 active:bg-red-50"
            : "text-text-primary hover:bg-background focus:bg-background active:bg-background"
        }`}
      >
        <Icon size={iconSize} aria-hidden className={`shrink-0 ${it.iconClass ?? (it.danger ? "text-red-500" : "text-text-secondary")}`} />
        <span className="flex-1 truncate">{it.label}</span>
        {it.shortcut && !isSheet && (
          <kbd className="ml-16 shrink-0 text-[11px] font-sans text-text-tertiary tracking-[0.2px]">{it.shortcut}</kbd>
        )}
      </button>
    );
  }

  function renderGroups(groups: (Item | false | null | undefined)[][], extra?: Record<number, React.ReactNode>) {
    const clean = groups.map((g) => g.filter(Boolean) as Item[]);
    const out: React.ReactNode[] = [];
    let first = true;
    clean.forEach((g, gi) => {
      if (!g.length && !extra?.[gi]) return;
      if (!first) out.push(<div key={`sep-${gi}`} role="separator" className={`h-px bg-border ${isSheet ? "my-6" : "my-4"}`} />);
      first = false;
      g.forEach((it) => out.push(renderItem(it)));
      if (extra?.[gi]) out.push(<div key={`extra-${gi}`}>{extra[gi]}</div>);
    });
    return out;
  }

  function wrap(children: React.ReactNode) {
    if (isSheet) {
      return (
        <div className="fixed inset-0 z-[1000] flex flex-col justify-end" onContextMenu={(e) => e.preventDefault()}>
          {/* Fons: el clic fora el gestiona el listener de mousedown */}
          <motion.div
            className="absolute inset-0 bg-black/40"
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.15 }}
          />
          <motion.div
            ref={ref}
            role="menu"
            aria-label={`Accions per a ${node.nom}`}
            onKeyDown={handleMenuKeyDown}
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            transition={{ type: "spring", damping: 32, stiffness: 380 }}
            className="relative bg-surface rounded-t-[20px] shadow-2xl max-h-[85vh] overflow-y-auto pb-[max(12px,env(safe-area-inset-bottom))]"
          >
            <div className="flex justify-center pt-10 pb-4" aria-hidden>
              <span className="w-[40px] h-[4px] rounded-full bg-[#D5DDE7]" />
            </div>
            <div className="flex items-center gap-12 px-20 pt-6 pb-14 border-b border-border">
              <DriveTypeTile tipus={node.tipus} mimetype={node.mimetype} nom={node.nom} color={node.color} size={40} />
              <p className="flex-1 min-w-0 text-[15px] font-semibold text-text-primary truncate">{node.nom}</p>
            </div>
            <div className="py-6">{children}</div>
          </motion.div>
        </div>
      );
    }
    return (
      <motion.div
        ref={ref}
        role="menu"
        aria-label={`Accions per a ${node.nom}`}
        style={style}
        onKeyDown={handleMenuKeyDown}
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.1, ease: "easeOut" }}
        className="bg-surface border border-border rounded-card shadow-[0_10px_38px_-10px_rgba(13,27,42,0.25),0_4px_12px_-4px_rgba(13,27,42,0.10)] py-6 min-w-[240px] origin-top-left"
        onContextMenu={(e) => e.preventDefault()}
      >
        {children}
      </motion.div>
    );
  }

  if (inTrash) {
    return wrap(renderGroups([
      [
        { key: "restore", label: "Restaurar", icon: RotateCcw, onClick: () => onRestore?.() },
        onSelect && { key: "select", label: "Seleccionar", icon: CheckSquare, onClick: onSelect },
      ],
      [
        onDelete && { key: "delete", label: "Eliminar definitivament", icon: Trash2, onClick: onDelete, danger: true, shortcut: "Supr" },
      ],
    ]));
  }

  const colorPicker = node.tipus === "CARPETA" && onColorChange && showColorPicker ? (
    <div role="group" aria-label="Color de carpeta" className={`flex flex-wrap gap-8 ${isSheet ? "px-20 pb-12 pt-4" : "pl-40 pr-12 pb-8 pt-2"}`}>
      {FOLDER_COLORS.map((c) => {
        const current = (node.color ?? null) === c.value;
        return (
          <button
            key={c.label}
            type="button"
            data-color-swatch
            title={c.label}
            aria-label={`Color ${c.label}`}
            aria-pressed={current}
            onClick={() => { onColorChange(node.id, c.value); onClose(); }}
            className={`${isSheet ? "w-[32px] h-[32px]" : "w-[22px] h-[22px]"} rounded-full border-2 transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-1 ${
              c.value === null ? "bg-gray-300 border-gray-400" : "border-white shadow"
            } ${current ? "ring-2 ring-offset-2 ring-text-secondary" : ""}`}
            style={c.value ? { backgroundColor: c.value } : undefined}
          />
        );
      })}
    </div>
  ) : null;

  return wrap(renderGroups([
    [
      onSelect && { key: "select", label: "Seleccionar", icon: CheckSquare, onClick: onSelect },
      onInfo && { key: "info", label: "Detalls", icon: Info, onClick: onInfo },
      onShowInFolder && { key: "folder", label: "Mostrar a la carpeta", icon: FolderOpen, onClick: onShowInFolder },
      node.tipus === "FITXER" && { key: "download", label: "Descarregar", icon: Download, onClick: () => { window.open(`/api/drive/download/${node.id}`); } },
    ],
    [
      onShare && { key: "share", label: "Compartir amb...", icon: Share2, onClick: onShare },
      onMove && { key: "move", label: "Moure a...", icon: FolderInput, onClick: onMove },
      onRename && { key: "rename", label: "Reanomenar", icon: Pencil, onClick: onRename, shortcut: "F2" },
      node.tipus === "FITXER" && onDuplicate && { key: "dup", label: "Fer una còpia", icon: Copy, onClick: onDuplicate },
    ],
    [
      onToggleStar && {
        key: "star",
        label: node.estelat ? "Treure de destacats" : "Afegir a destacats",
        icon: Star,
        onClick: onToggleStar,
        shortcut: "S",
        iconClass: node.estelat ? "text-amber-400 fill-amber-400" : undefined,
      },
      node.tipus === "CARPETA" && onColorChange && {
        key: "color",
        label: "Color de carpeta",
        icon: Palette,
        onClick: () => setShowColorPicker((v) => !v),
        keepOpen: true,
        expanded: showColorPicker,
      },
    ],
    [
      node.tipus === "FITXER" && onReprocessIA && { key: "ia", label: "Reprocessar IA", icon: RefreshCw, onClick: onReprocessIA },
    ],
    potAltaveu ? [
      {
        key: "altaveu-obre",
        label: "Obre a Altaveu",
        icon: Clapperboard,
        onClick: () => {
          obreDriveAAltaveu(node.id, node.nom).then((ruta) => router.push(ruta), (e: Error) => toastError(e.message || "No s'ha pogut obrir a Altaveu"));
        },
      },
      {
        key: "altaveu-mitjans",
        label: "Afegeix als mitjans d'Altaveu",
        icon: ListPlus,
        onClick: () => {
          afegeixDriveAMitjans(node.id).then(
            (r) => toastOk(r.reutilitzat ? "Ja era als mitjans d'Altaveu" : "Afegit als mitjans d'Altaveu", { action: { label: "Obre", onClick: () => router.push("/altaveu/mitjans") } }),
            (e: Error) => toastError(e.message || "No s'ha pogut afegir"),
          );
        },
      },
    ] : [],
    onPdfTool ? pdfToolEntries(node).map((e) => ({ key: `pdf-${e.mode}`, label: e.label, icon: e.icon, onClick: () => onPdfTool(e.mode) })) : [],
    [
      onDelete && { key: "delete", label: "Moure a la paperera", icon: Trash2, onClick: onDelete, danger: true, shortcut: "Supr" },
    ],
  ], colorPicker ? { 2: colorPicker } : undefined));
}
