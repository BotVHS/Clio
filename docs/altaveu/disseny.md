# Altaveu: disseny visual, UX i UI

> Estudi de xarxes socials de l'espai municipal. Document de disseny per a la implementació.
> Abast: cua de clips, editor de vídeo, cites, biblioteca, marca, menú contextual i modal ràpid des de Plens.
> L'anàlisi funcional (API, models, cua de servidor) la fa un altre document; aquí es defineix **com es veu i com es comporta**.

**Convencions d'aquest document**

- Escala d'espaiat de Clio **1:1 en píxels** (`tailwind.config.ts`): `px-12` = 12 px, `gap-6` = 6 px. Valors disponibles: 1–12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60, 64, 72, 80, 96. Qualsevol altre valor va entre claudàtors (`h-[30px]`, `w-[348px]`).
- `h-*`/`w-*` també fan servir aquesta escala (`h-44` = 44 px).
- Els components existents que es reutilitzen s'indiquen amb el camí: `ActionButton`, `IconButton`, `ToolButton`, `Modal`, `Popover`, `MenuItem`, `EmptyState`, `SearchInput`, `controlCls` (de `components/municipi/tauler/ui.tsx`); `BarraProgres`, `Miniatura`, `colorParlant`, `formatTemps`, `tempsRelatiu`, `copiaText` (de `components/municipi/plens/ui.tsx` i `lib/municipi-plens.ts`); `AvatarRegidor`, `colorDeGrup` (de `components/municipi/plens/regidors-ui.tsx`); `MenuAccions` (`components/ui/MenuAccions.tsx`); `useLongPress` (`components/drive/useLongPress.ts`); `JobQueueSummary`, `SegmentedControl`, `Drawer`, `ConfirmDialog` (de `components/parlament/ui/*`); `useToast` (`components/ui/Toast.tsx`, admet `action`).
- Prioritats: **P0** imprescindible per a la primera versió, **P1** següent iteració, **P2** millora.

---

## 0. Índex

1. Principis visuals i "mode estudi"
2. Arquitectura d'informació i navegació
3. Estats d'un clip (model visual comú)
4. Cua de clips (`/altaveu`)
5. Editor de vídeo (`/altaveu/clips/[id]`): escriptori
6. Editor de vídeo: mòbil
7. Línia de temps
8. Transcripció sincronitzada
9. Subtítols: inspector i plantilles
10. Formats i reenquadrament
11. Rètols, ganxo, marca, barra de progrés, intro/outro
12. Àudio, velocitat, silencis i foses
13. Exportació i descàrrega
14. Menú contextual a la transcripció del ple
15. Modal ràpid "Genera clip per a xarxes"
16. Cites, Biblioteca i Marca
17. Interaccions, gestos, hàptica i dreceres
18. Estats globals (carregant, buit, error, parcial)
19. Accessibilitat
20. Microcopy (glossari i textos)
21. Components a crear (llista prioritzada)
22. Dependències de dades que el disseny necessita

---

## 1. Principis visuals i "mode estudi"

### 1.1 Decisió: dos ambients

| Superfície | Ambient | Per què |
|---|---|---|
| Cua, Biblioteca, Cites (llistat), Marca, menú contextual, modal ràpid (excepte l'escenari del vídeo) | **Clar Clio** (`bg-background`, targetes `bg-surface`) | Són pantalles de gestió: llistes, filtres, estats. Han de ser germanes de Plens i del Tauler. |
| Editor de vídeo, editor de cites (escenari) i l'**escenari** del modal ràpid (el rectangle del vídeo) | **Mode estudi fosc** | (1) El color i el contrast del vídeo es jutgen malament sobre blanc: un fons clar fa semblar el vídeo apagat i encega a la nit. (2) Convenció universal dels editors (Premiere, Resolve, CapCut): l'usuari reconeix "ara estic editant". (3) Redueix soroll: el contingut (el vídeo) és l'únic element lluminós. (4) Clio ja té precedents foscos (`bg-slate-950` al mode lectura de mocions, `bg-slate-900` a la barra de selecció de la transcripció, `HeroCard`). |

**Com conviuen**: l'editor no és una pàgina "dins" del marc clar, és una **capa de pantalla completa** (`fixed inset-0 z-[100]`) que tapa la capçalera de l'espai, les pestanyes i la `BottomNav` (z-50). S'hi entra des de la cua (clar) i se'n surt amb "Torna a la cua" (fletxa a dalt a l'esquerra) o `Esc` quan no hi ha cap panell obert. La transició és un fos de 150 ms (`motion-reduce:` sense animació). Els diàlegs (`Modal`, z-[200]) i els toasts queden per sobre i **mantenen l'estil clar** (no cal tematitzar-los): un diàleg clar sobre l'estudi fosc es llegeix com "pregunta del sistema", que és el que és.

No hi ha commutador clar/fosc: l'editor és sempre fosc. (Simplicitat; és una eina, no una preferència.)

### 1.2 Paleta del mode estudi (classes Tailwind existents)

Definir-la com a constants de classes a `components/municipi/altaveu/estudi.ts` (objecte `ESTUDI`) per no repetir cadenes.

| Rol | Classe | Notes |
|---|---|---|
| Fons de l'aplicació (darrere el visor) | `bg-slate-950` | #020617 |
| Panells (inspector, transcripció, línia de temps) | `bg-slate-900` | |
| Elevat (popovers, fulls inferiors, pistes actives, inputs) | `bg-slate-800` | |
| Vora entre panells | `border-slate-800` | 1 px |
| Vora de control | `border-slate-700`, hover `border-slate-600` | |
| Text primari | `text-slate-100` | 17:1 sobre slate-950 |
| Text secundari | `text-slate-400` | 7,9:1 sobre slate-950, 6,4:1 sobre slate-900 → AA |
| Text terciari / icones decoratives | `text-slate-500` | **Només** decoratiu o ≥ 14 px bold (3,9:1 sobre slate-900) |
| Hover de fila/botó | `hover:bg-white/5` | |
| Seleccionat / premut | `bg-white/10 text-white` | |
| Accent de selecció, focus, enllaços | `sky-400` (`text-sky-300` per a text petit, `ring-sky-400`) | sky-300 sobre slate-900: 10:1 |
| Focus visible | `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900` | |
| Botó primari | `bg-brand text-white ring-1 ring-inset ring-white/15 hover:bg-[#1a5d99]` | Es manté el blau de Clio. El `ring` fa que no es perdi sobre el fons fosc; en hover s'**aclareix** (no s'enfosqueix com al clar). |
| Botó secundari | `bg-slate-800 text-slate-100 border border-slate-700 hover:bg-slate-700` | |
| Botó fantasma / icona | `text-slate-400 hover:text-white hover:bg-white/10` (equival a `IconButton tone="onDark"`) | |
| Mànecs de retall (in/out) | `bg-amber-400` / `text-slate-950` per a la icona del mànec | Groc = "retall" (convenció NLE) |
| Línia del "tall original" | `border-amber-300/70 border-dashed` | |
| Capçal de reproducció (playhead) | `bg-white` (línia 2 px) + cap `bg-white` | Neutre: no competeix amb els estats |
| Línia d'imantació (snap) | `bg-sky-400` | Apareix 300 ms |
| Zona recuperable (fora del tall, material descarregat) | `bg-[repeating-linear-gradient(135deg,rgba(255,255,255,0.05)_0_6px,transparent_6px_12px)]` + contingut a `opacity-40` | Ratllat subtil |
| Material no descarregat | `bg-slate-950` amb vora `border-dashed border-slate-700` | |
| Error | `bg-red-500/10 border-red-500/30 text-red-300` | |
| Èxit | `bg-emerald-500/10 border-emerald-500/30 text-emerald-300` | |
| Avís | `bg-amber-500/10 border-amber-500/30 text-amber-200` | |
| En curs | `bg-indigo-500/10 border-indigo-400/30 text-indigo-200` | |
| Ombra de capes flotants | `shadow-[0_8px_30px_rgba(0,0,0,0.5)]` | |

**Colors dels grups municipals** (`colorDeGrup`) es fan servir tal qual a la pista de parlants i als rètols. Sobre fons fosc, si el color del grup té lluminància < 0,15 (p. ex. un blau marí), s'afegeix `ring-1 ring-inset ring-white/20` al bloc perquè es distingeixi del fons.

### 1.3 Tipografia i mides

- Igual que la resta de Clio: Geist (`font-sans`), cos 13 px, meta 11–12 px, etiquetes de secció `text-[10px] font-bold uppercase tracking-[1.5px]`.
- A l'editor, totes les xifres de temps són `tabular-nums` i amb format `m:ss,d` (`1:23,4`) dins el clip i `h:mm:ss` per a referències al ple.
- Icones lucide de 14 px (barres d'eines escriptori), 16 px (inspector), 20 px (barra d'eines mòbil, menús en full inferior).

### 1.4 Sobrietat

Res de gradients cridaners ni vidres. L'única "llum" de la interfície és el vídeo. Els colors forts es reserven per a: mànecs de retall (ambre), selecció (sky), colors de grup (pista de parlants i rètols) i estats.

---

## 2. Arquitectura d'informació i navegació

### 2.1 Pestanya principal

A `components/municipi/MunicipiTabs.tsx`, just **després de "Plens"** (l'origen dels clips):

```ts
...(can("altaveu") ? [{ href: "/altaveu", label: "Altaveu", icon: Megaphone }] : []),
```

Permís nou `altaveu` (VIEW: veure cua i biblioteca, descarregar; EDIT: crear, editar, exportar, eliminar, configurar la marca).

P2: comptador discret a la pestanya quan hi ha feina en curs: `<span className="ml-2 min-w-[16px] h-[16px] px-4 rounded-pill bg-indigo-50 text-indigo-700 text-[10px] font-semibold tabular-nums inline-flex items-center justify-center">2</span>` amb `aria-label="2 clips en curs"`.

### 2.2 Subseccions (control segmentat, mateix patró que `PlensSubTabs`)

Fitxer `components/municipi/altaveu/AltaveuSubTabs.tsx`, renderitzat al `layout.tsx` de `app/(app)/municipi/[slug]/altaveu/`.

| Subpestanya | Ruta | Icona | Contingut |
|---|---|---|---|
| Cua | `/altaveu` | `ListVideo` | Clips en preparació, per editar, renderitzant, amb error. Porta d'entrada. |
| Biblioteca | `/altaveu/biblioteca` | `Library` | Vídeos exportats, llestos per publicar. |
| Cites | `/altaveu/cites` | `Quote` | Targetes-imatge amb frases d'intervencions. |
| Marca | `/altaveu/marca` | `Palette` | Plantilles de marca del municipi i dels grups (només amb EDIT). |

Rutes de pantalla completa (fora del control segmentat, amb l'estudi fosc):

| Ruta | Pantalla |
|---|---|
| `/altaveu/clips/[id]` | Editor de vídeo |
| `/altaveu/cites/[id]` | Editor de cita |

La subpestanya activa es calcula com a `PlensSubTabs.tabActiva`. "Cua" és activa a `/altaveu` i a `/altaveu/clips/*` (tot i que l'editor la tapa).

### 2.3 Fluxos d'entrada

```
Plens › Ple › Transcripció ──clic dret / mantenir premut──► Menú contextual
   ├─ Genera clip per a xarxes ─► Modal ràpid ─┬─ Exporta ─► (cua, render) ─► descàrrega
   │                                           └─ Obre a l'editor ─► /altaveu/clips/[id]
   ├─ Envia a la cua d'Altaveu ─► toast "Afegit a la cua" [Obre]
   └─ Crea una cita ─► /altaveu/cites/[id]
Altaveu › Cua ─► clic a un clip LLEST ─► Editor ─► Exporta ─► Cua (renderitzant) ─► Biblioteca
```

---

## 3. Estats d'un clip (model visual comú)

Un sol mapa d'estat → aparença a `components/municipi/altaveu/estats.ts` (com `ESTAT_META` de `plens/ui.tsx`), utilitzat a la cua, l'editor, el modal i els toasts.

| Estat | Etiqueta | Classes del badge (`rounded-pill border text-[11px] font-semibold px-8 py-[2px]`) | Icona | Barra (`BarraProgres barCls`) | Fases en paraules (`fase`) |
|---|---|---|---|---|---|
| `PENDENT` | A la cua | `bg-slate-100 text-slate-600 border-slate-200` | `Clock` | `bg-slate-400`, `indeterminate` | "Esperant torn · posició 3" |
| `PREPARANT` | Preparant | `bg-sky-50 text-sky-700 border-sky-200` | `Loader2` (gira) | `bg-sky-500` | "Descarregant el tros del vídeo" → "Extraient l'àudio" → "Alineant les paraules" → "Generant miniatures i forma d'ona" |
| `LLEST` | Llest per editar | `bg-brand-light text-brand border-brand/20` | `Scissors` | — | — |
| `RENDERITZANT` | Renderitzant | `bg-indigo-50 text-indigo-700 border-indigo-200` | `Loader2` (gira) | `bg-indigo-500` | "Preparant capes" → "Renderitzant 9:16" → "Renderitzant 16:9" → "Desant el fitxer" |
| `EXPORTAT` | Exportat | `bg-emerald-50 text-emerald-700 border-emerald-200` | `CheckCircle2` | — | "Exportat fa 3 min" |
| `ERROR` | Error | `bg-red-50 text-red-700 border-red-200` | `AlertTriangle` | `bg-red-500` (congelada on ha fallat) | Missatge humà, p. ex. "No s'ha pogut descarregar el vídeo de YouTube" |

Marcador addicional (no és un estat de cua): **"Canvis sense exportar"** quan un clip `EXPORTAT` s'ha editat després: `bg-amber-50 text-amber-800 border-amber-200`, icona `PenLine`.

Al mode estudi fosc, el mateix badge usa la variant fosca: `bg-{c}-500/10 text-{c}-200 border-{c}-400/30` (slate → `bg-white/5 text-slate-300 border-white/10`; brand → `bg-sky-500/10 text-sky-200 border-sky-400/30`).

Regles de progrés (principi "progrés llegible"): **barra + percentatge + fase en paraules + temps relatiu** ("iniciat fa 40 s"). Si hi ha estimació, "queda ~1 min". `animate-pulse` només a l'estat en curs (`motion-reduce:animate-none`). Canvis d'estat anunciats per `aria-live="polite"`.

---

## 4. Cua de clips (`/altaveu`)

### 4.1 Escriptori (≥ 1024 px)

```
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ [Cua] [Biblioteca] [Cites] [Marca]                                     (control segmentat)│
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ ┌ RESUM DE LA CUA ──────────────────────────────────────────────────────────────────────┐ │
│ │ 62 %   5 de 8 clips · 2 en curs                                   [Pausa la cua]?(P2) │ │
│ │ ███████████████▓▓▓▓▓▒▒▒░░░░░░ (barra segmentada per estat)                            │ │
│ │ ■ Exportats 4  ■ Renderitzant 1  ■ Preparant 1  ■ Llestos 1  ■ Error 1                 │ │
│ └───────────────────────────────────────────────────────────────────────────────────────┘ │
│ [🔍 Cerca per text o regidor…   ] [Tots 8][Per editar 1][En curs 2][Exportats 4][Error 1] │
│                                   [Format ▾] [Ple ▾] [Regidor ▾]         Ordena: [Recents▾]│
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ ┌──────────┐ Marta Puig — «Aquest pressupost deixa fora els barris…»   [Llest per editar]│
│ │ ▶ 0:48   │ Ple ordinari de març 2026 · 1:23:45 – 1:24:33 · PSC                       │
│ │  (16:9)  │ [9:16] [16:9]  · Subtítols · creat per Anna fa 2 h        [Edita] [···]     │
│ └──────────┘                                                                            │
│ ┌──────────┐ Joan Ribes — «Votarem en contra…»                           [Renderitzant] │
│ │   ░░░    │ Ple extraordinari de febrer 2026 · 0:12:10 – 0:13:02                     │
│ │          │ Renderitzant 9:16 · iniciat fa 40 s · queda ~1 min                  62 %   │
│ └──────────┘ ████████████████████░░░░░░░░░░░                                          │
│ ...                                                                                     │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

**Contenidor**: `max-w-[1100px] space-y-12`.

**Resum agregat**: reutilitzar `JobQueueSummary` (`components/parlament/ui/jobs.tsx`) amb `titol="Cua d'Altaveu"` i `unitat="clips"`, mapant `PENDENT→queued`, `PREPARANT|RENDERITZANT→running`, `LLEST→paused` (etiqueta "Per editar"), `EXPORTAT→done`, `ERROR→error`. Només es mostra si hi ha **≥ 1 clip en curs o ≥ 4 clips** a la cua (amb 1–3 clips aturats és soroll).

**Barra de filtres** (`flex flex-wrap items-center gap-8`):
- `SearchInput` `wrapperClassName="flex-1 min-w-[200px] sm:max-w-[280px]"`, placeholder "Cerca per text o regidor…".
- Xips d'estat: `SegmentedControl size="sm"` amb `count` (Tots · Per editar · En curs · Exportats · Error). "En curs" agrupa `PENDENT`+`PREPARANT`+`RENDERITZANT`. El xip "Error" només apareix si n'hi ha (> 0), amb el comptador en `text-red-700`.
- `FilterSelect` (`components/parlament/ui/navigation.tsx`) per a **Format** (Tots, 9:16, 1:1, 4:5, 16:9), **Ple** (llista de plens amb clips, títol de període), **Regidor** (`RegidorPickerButton`, mostra el color del grup).
- Ordenació a la dreta: Recents / Ple / Durada.
- Si hi ha filtres actius: fila "Només: [xip ×] [xip ×] · Treu els filtres", amb el mateix estil que els filtres de la transcripció (`PleVisor.tsx` ~l. 1140).

**Fila de clip** (`<li>`; mateix patró que la targeta de ple a `PlensApp.tsx` ~l. 813):

```
li: group relative flex gap-12 p-12 sm:p-14 rounded-card border bg-surface shadow-card transition-all
    border-border hover:border-slate-300 hover:shadow-card-hover
    (ERROR → border-red-200)
```

- **Miniatura** `w-[144px]` (`Miniatura` amb `src` = fotograma del clip o, mentre no n'hi ha, la miniatura de YouTube). Superposicions:
  - durada a baix a la dreta: `absolute bottom-4 right-4 px-4 py-[1px] rounded-[4px] bg-slate-900/80 text-white text-[10px] font-semibold tabular-nums`.
  - si l'estat és en curs: `absolute inset-0 bg-slate-900/25` i, centrat, el percentatge `text-white text-[12px] font-semibold`.
  - si el clip té format vertical principal, una silueta 9:16 a dins (`absolute inset-y-4 left-1/2 -translate-x-1/2 aspect-[9/16] ring-1 ring-white/80 rounded-[2px]`) que indica l'enquadrament triat.
- **Títol** `text-[14px] font-semibold text-text-primary line-clamp-1`: "Nom del regidor — «primeres paraules…»" (editable a l'editor). Enllaç a l'editor si `LLEST`/`EXPORTAT`.
- **Meta** `text-[12px] text-text-tertiary truncate`: "Ple ordinari de març 2026 · 1:23:45 – 1:24:33 · PSC". El rang és un enllaç discret al ple en aquell moment (`hover:text-brand`).
- **Xips de format** `inline-flex h-[20px] px-6 rounded-[5px] border border-border bg-background text-[10px] font-semibold tabular-nums text-text-secondary` ("9:16", "16:9"); xip "Subtítols" amb icona `Captions` 11 px.
- **Autoria** "creat per Anna fa 2 h" (`tempsRelatiu`).
- **Badge d'estat** a dalt a la dreta (`hidden sm:inline-flex`).
- **Progrés** (si està en curs): exactament el bloc de `PlensApp.tsx` ~l. 885 (fase + "iniciat fa…" + % + `BarraProgres`).
- **Error**: `p` `text-[12px] text-red-700` amb el missatge + botó `ActionButton variant="secondary" size="sm"` "Torna-ho a provar" (icona `RotateCcw`).
- **Acció principal contextual** (a la dreta, `ActionButton size="sm"`):

  | Estat | Acció principal | Variant |
  |---|---|---|
  | PENDENT / PREPARANT | (cap; només `···`) | |
  | LLEST | Edita (`Scissors`) | `primary` |
  | RENDERITZANT | (cap) | |
  | EXPORTAT | Descarrega (`Download`); si hi ha diversos formats, `MenuAccions` amb un ítem per format "9:16 · 1080×1920 · 12 MB" | `secondary` |
  | ERROR | Torna-ho a provar | `secondary` |

- **Menú `···`** (`MenuAccions`): Obre a l'editor · Duplica · Veure al ple (`ExternalLink`) · Copia l'enllaç · Cancel·la (si en curs) · *separat* Elimina (`tone="danger"`, amb `ConfirmDialog`: "Eliminar el clip «…»? Els fitxers exportats també s'esborraran.").

**Ordre per defecte**: en curs primer (per posició a la cua), després "Per editar", després la resta per data de modificació.

**Temps real**: polling cada 2 s mentre hi hagi clips en curs (o SSE si l'anàlisi funcional ho preveu); en passar a `EXPORTAT` o `ERROR`, el badge fa un fos de color de 300 ms i s'anuncia a una regió `aria-live="polite"` oculta ("Clip de Marta Puig exportat").

### 4.2 Mòbil (360 px)

```
┌────────────────────────────────┐
│ [Cua][Biblioteca][Cites][Mar…] │  ← scroll horitzontal
│ ┌ 62 % · 5 de 8 · 2 en curs ─┐ │
│ │ ███████▓▓▓▒░░░              │ │  ← resum compacte (sense llegenda)
│ └─────────────────────────────┘ │
│ [🔍 Cerca…            ][⚙ 2]   │  ← "Filtres (2)" obre full inferior
│ [Tots 8][Per editar 1][En cu…] │  ← xips, scroll horitzontal
│ ┌────────────────────────────┐ │
│ │┌──────┐ Marta Puig          │ │
│ ││ 0:48 │ «Aquest pressupost…»│ │
│ │└──────┘ Ple març · 1:23:45  │ │
│ │ [Llest per editar]   [Edita]│ │
│ └────────────────────────────┘ │
│ ┌────────────────────────────┐ │
│ │┌──────┐ Joan Ribes          │ │
│ ││ 62 % │ «Votarem en contra…»│ │
│ │└──────┘ Renderitzant 9:16   │ │
│ │ ███████████░░░░░░  · ~1 min │ │
│ └────────────────────────────┘ │
└────────────────────────────────┘
```

- Miniatura `w-[96px]`; títol a 2 línies (`line-clamp-2 text-[13px]`); la meta es redueix a "Ple de març · 1:23:45".
- Badge i acció principal en una fila inferior `flex items-center justify-between mt-6`; botó `h-[32px]` mínim.
- Tota la targeta és tocable (obre l'editor si `LLEST/EXPORTAT`); el `···` té `size={32}`.
- Filtres de Format/Ple/Regidor en un full inferior (`Drawer` no: usar el patró de full de `MenuAccions` a mòbil, `rounded-t-[20px]`, controls `h-44`), amb "Aplica" (primari, a baix, `h-44 w-full`) i "Neteja".
- El resum agregat es compacta: només percentatge, recompte i barra (sense llegenda); tocar-lo filtra per "En curs".

### 4.3 Estats de la cua

| Estat | Disseny |
|---|---|
| Carregant | 4 files skeleton: `flex gap-12 p-12 rounded-card border border-border bg-surface` amb `Skeleton` de `w-[144px] aspect-video rounded-small` (mòbil `w-[96px]`) + 3 línies (`h-[14px] w-2/3`, `h-[12px] w-1/2`, `h-[20px] w-[120px]`). Sense resum. |
| Buit (cap clip mai) | `EmptyState` gran, icona `Megaphone` 20 px. Títol: "Encara no hi ha cap clip". Text: "Obre un ple, fes clic dret (o mantén premuda) una intervenció i tria «Genera clip per a xarxes»." Acció: `ActionButton` "Ves als plens" (`Mic`) → `/plens/llista`. |
| Buit per filtres | `EmptyState compact` "Cap clip amb aquests filtres" + botó fantasma "Treu els filtres". |
| Error de càrrega | Targeta `rounded-card border border-red-200 bg-red-50 px-16 py-14` amb `AlertTriangle` i "No s'ha pogut carregar la cua." + `ActionButton variant="secondary" size="sm"` "Torna-ho a provar". |
| Parcial (alguns clips amb error) | El resum mostra el segment vermell; a dalt de la llista, avís `bg-amber-50 border-amber-200 text-amber-800 text-[12px] rounded-card px-12 py-8`: "2 clips han fallat." + enllaç "Torna'ls a provar tots". |

---

## 5. Editor de vídeo: escriptori (≥ 1024 px)

### 5.1 Carcassa

`EditorShell`: `fixed inset-0 z-[100] flex flex-col bg-slate-950 text-slate-100` + bloqueig del scroll del `body`.

```
xl (≥ 1280): grid-cols-[320px_minmax(0,1fr)_348px]
lg (1024–1279): grid-cols-[minmax(0,1fr)_348px]  (la transcripció passa a ser una pestanya de l'inspector)
files: grid-rows-[48px_minmax(0,1fr)_var(--alt-timeline)]   (--alt-timeline per defecte 240px)
```

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│ ← Cua │ Marta Puig — «Aquest pressupost…» ✎ │ ✓ Desat   ↶ ↷ │ [9:16][1:1][4:5][16:9] │ ⌨ │[Exporta]│ 48
├───────────────────┬──────────────────────────────────────────────────┬──────────────────────────┤
│ TRANSCRIPCIÓ  🔍  │                                                  │ ▣ │ RETALL               │
│───────────────────│              ┌────────────┐                      │ ⊞ │ Entrada  1:02,4  [⟲]  │
│ ● Marta Puig PSC  │              │            │                      │ Aa│ Sortida  1:50,8  [⟲]  │
│ 1:23:45           │              │   VÍDEO    │                      │ ⌖ │ Durada   0:48,4       │
│ ░░ …i per això ░░ │              │   9:16     │                      │ ▭ │ ────────────────────  │
│ Aquest pressupost │              │  [subtít.] │                      │ ◐ │ AMPLIA EL TALL        │
│ deixa fora els    │              │            │                      │ ♪ │ [−10 s] Inici [+10 s] │
│ barris del nord…  │              └────────────┘                      │ ⤓ │ [−10 s] Final [+10 s] │
│ ● Alcaldessa      │                                                  │   │ ☐ Ajusta a frases     │
│ …                 │ 1:23,4 / 0:48,4   ⏮ ◀◀ ▶ ▶▶ ⏭   ⟳  1× ▾  ⊡ ⛶   │   │                      │
├───────────────────┴──────────────────────────────────────────────────┴──────────────────────────┤
│ ⌖ ✂ ⌫  ⛬ Silencis │                   1:23,4                     │ − ━━━●━━ + Ajusta │ ═ (redim.)│ 32
│ ─────────────────┬────────────────────────────────────────────────────────────────────────────── │
│ (capçal de pista)│ 0:50    1:00    1:10    1:20 ▼  1:30    1:40    1:50    2:00                  │ 24
│ V1 Vídeo   👁   │░░░░░░▌[▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓]▐░░░░░░░                       │ 56
│ Parlants        │░░░░░░▌[█ Alcaldessa █│████ Marta Puig ███████████████████]▐░░░░░░            │ 20
│ A1 Àudio   🔊   │░░░░░░▌[ ▁▃▅▇▅▃▁▂▅▇▇▅▃│▂▁▃▅▇▅▃▂▁▃▅▇▅▃▁▂▃▅▇▅▃ ]▐░░░░░░                         │ 48
│ Subtítols  👁   │       [AQUEST│PRESSU│POST DEIXA│FORA ELS│BARRIS]                               │ 28
│ Gràfics    👁   │       [Rètol: Marta Puig ────]  [Títol ──────────────────]                   │ 24
│                 │  ┊tall original┊                                    ┊tall original┊          │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

### 5.2 Barra superior (48 px)

`h-48 flex items-center gap-8 px-12 border-b border-slate-800 bg-slate-900`

| Element | Especificació |
|---|---|
| Torna | `IconButton tone="onDark" size={32}` amb `ArrowLeft`, `aria-label="Torna a la cua"`; en escriptori, text "Cua" visible `text-[12px]`. |
| Títol | `input` en línia: `bg-transparent text-[14px] font-semibold text-slate-100 truncate max-w-[360px] rounded-[6px] px-6 h-[30px] hover:bg-white/5 focus:bg-slate-800 focus:ring-2 focus:ring-sky-400`. Placeholder "Sense títol". Icona `Pencil` 12 px `text-slate-500` visible en hover. |
| Origen | Sota/al costat del títol (xl): `text-[11px] text-slate-400` "Ple de març 2026 · 1:23:45" (enllaç al ple, `hover:text-sky-300`). |
| Estat de desat | `text-[11px] text-slate-400` amb icona: `Check` "Desat" / `Loader2` "Desant…" / `CloudOff` `text-amber-200` "Sense connexió: es desarà en tornar". `aria-live="polite"`. |
| Desfés / Refés | 2× `IconButton tone="onDark" size={32}` (`Undo2`, `Redo2`). `title` dinàmic: "Desfés: Mou l'entrada (Ctrl+Z)". Desactivats sense historial. |
| Format | `SegmentedControl` fosc (variant: contenidor `bg-slate-800 border-slate-700`, opció activa `bg-slate-950 text-white shadow-none ring-1 ring-white/10`, inactiva `text-slate-400 hover:text-white`) amb 4 opcions amb icona de proporció (rectangle dibuixat amb un `span` de `border-[1.5px] border-current rounded-[2px]` de 8×14, 12×12, 10×12, 14×8) + text "9:16", "1:1", "4:5", "16:9". El format actiu és la **variant que s'està editant**; cada variant té el seu enquadrament i posició de subtítols. Un punt `w-[5px] h-[5px] rounded-full bg-sky-400` sobre les variants marcades per exportar. |
| Dreceres | `IconButton` `Keyboard` → diàleg de dreceres (`?`). |
| Exporta | Botó primari fosc `h-[32px] px-14 text-[13px] font-semibold` amb `Download` 14 px. Si hi ha un render en curs d'aquest clip, es converteix en un indicador `inline-flex gap-6 h-[32px] px-12 rounded-small bg-indigo-500/10 border border-indigo-400/30 text-indigo-200` "Renderitzant 62 %" amb `BarraProgres` mini (`height={3}`) a sota; clicar-lo obre el panell Exporta. |

### 5.3 Visor (columna central)

- Fons `bg-slate-950`. El marc del vídeo es centra amb `flex items-center justify-center p-16` i s'ajusta (`max-h-full max-w-full aspect-[9/16]|[1/1]|[4/5]|[16/9]`).
- Marc: `relative overflow-hidden bg-black shadow-[0_8px_30px_rgba(0,0,0,0.5)] ring-1 ring-white/10`. Dins, `<video>` amb `object-cover` i l'enquadrament aplicat amb `transform: translate(x%) scale(s)` (vegeu §10). Les capes (subtítols, rètol, títol, logo, barra de progrés) són `absolute` amb mides en **percentatge de l'alçada del marc** (`font-size: calc(var(--h) * 0.055)`) perquè la previsualització sigui fidel al render.
- **Guies de zona segura** (botó `Grid2x2` a la barra de transport, tecla `G`): rectangles `border border-dashed border-white/30` amb etiquetes `text-[9px] text-white/50`: a 9:16, marge superior 14 %, inferior 20 %, dret 12 % ("Zona de la interfície de Reels/TikTok"). Les capes que hi entren mostren un contorn `ring-1 ring-amber-300` i un avís a l'inspector.
- **Selecció directa** de capes al visor: clicar subtítols, rètol, títol o logo els selecciona (contorn `ring-1 ring-sky-400` amb 4 nanses de 8 px `bg-white border border-sky-400`); arrossegar els mou (imantats a centre i marges, guia `bg-sky-400 w-px`); doble clic edita el text en línia.
- **Barra de transport** a sota del marc (`h-44 flex items-center gap-4 px-12 border-t border-slate-800 bg-slate-900`):
  - Esquerra: temps `text-[12px] font-semibold tabular-nums` "1:23,4" + `text-slate-500` "/ 0:48,4".
  - Centre: `SkipBack` (anar a l'entrada, `Shift+I`) · `ChevronsLeft` (−1 s) · **Play/Pause** `w-[36px] h-[36px] rounded-full bg-white text-slate-950 hover:bg-slate-200` · `ChevronsRight` (+1 s) · `SkipForward` (anar a la sortida).
  - Dreta: `Repeat` "Bucle del tall" (actiu per defecte, `aria-pressed`), velocitat de **previsualització** "1×" (popover 0,5× / 1× / 1,5× / 2×; no és la velocitat d'exportació), `Grid2x2` guies, `Maximize` pantalla completa del visor.

### 5.4 Inspector (columna dreta, 348 px)

Estructura: barra vertical d'eines (rail) `w-[48px] border-r border-slate-800 flex flex-col items-center gap-4 py-8` + panell `flex-1 overflow-y-auto`.

| Ordre | Eina (rail) | Icona | Panell |
|---|---|---|---|
| (lg) | Transcripció | `FileText` | §8 (només a lg; a xl és la columna esquerra) |
| 1 | Retall | `Scissors` | §7.6 |
| 2 | Format i enquadrament | `Crop` | §10 |
| 3 | Subtítols | `Captions` | §9 |
| 4 | Rètol i títol | `PanelBottom` | §11 |
| 5 | Marca | `Stamp` | §11.4 (logo, barra de progrés, intro/outro) |
| 6 | Àudio | `AudioLines` | §12 |
| 7 | Exporta | `Download` | §13 (al final del rail, separat amb `mt-auto`) |

Botó del rail: `w-[36px] h-[36px] rounded-small flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10`; actiu `bg-white/10 text-white` + barra `absolute left-0 w-[2px] h-[20px] bg-sky-400`. Tooltip a la dreta amb nom i drecera (`1`…`7`). `role="tablist" aria-orientation="vertical"`.

Panell: capçalera `px-16 pt-14 pb-10 text-[10px] font-bold uppercase tracking-[1.5px] text-slate-400`; seccions separades amb `border-t border-slate-800 px-16 py-14 space-y-10`; etiquetes de camp `text-[11px] font-semibold text-slate-400 mb-5`; controls `h-[34px] bg-slate-800 border border-slate-700 rounded-small px-10 text-[13px] text-slate-100 focus:border-sky-400 focus:ring-[3px] focus:ring-sky-400/20`.

Controls numèrics (temps, mida, posició): **camp amb arrossegament** (scrubbable number): `cursor-ew-resize` sobre l'etiqueta, arrossegar horitzontalment canvia el valor; fletxes ↑/↓ ±pas, `Shift` ×10. Sempre amb input editable.

Lliscadors: `input type="range"` estilitzat: pista `h-[4px] bg-slate-700 rounded-full`, part plena `bg-sky-400`, polze `w-[14px] h-[14px] rounded-full bg-white shadow`. Valor a la dreta `w-[44px] text-right tabular-nums text-[12px]`.

Interruptors (`role="switch"`): `w-[32px] h-[18px] rounded-full bg-slate-700` → `bg-sky-500`; polze `w-[14px] h-[14px] bg-white`.

### 5.5 Columna de transcripció (xl, 320 px)

Vegeu §8. `border-r border-slate-800 bg-slate-900 flex flex-col`; capçalera `h-[40px] px-12 flex items-center gap-8` amb títol de secció i `SearchInput` fosc compacte (icona que s'expandeix).

### 5.6 Redimensionar i plegar

- La vora superior de la línia de temps és una nansa `h-[6px] cursor-row-resize` (amb línia central `w-[32px] h-[2px] bg-slate-600 rounded-full`); alçada 160 px – 50 vh; es desa a `localStorage` (`altaveu.timelineH`).
- Les columnes laterals es poden plegar (botó `PanelLeftClose` / `PanelRightClose` a les seves capçaleres, `[` i `]` com a dreceres de teclat amb `Ctrl`); plegades queden a 0 (transcripció) o a només el rail (inspector).

---

## 6. Editor de vídeo: mòbil (< 1024 px)

Pensat per a **una mà, en vertical**: tot el que es toca sovint és al terç inferior.

### 6.1 Disposició

```
┌────────────────────────────────┐
│ ✕  Marta Puig — «Aquest…»  ↶ ↷ [Exporta]│ 48  (barra superior)
├────────────────────────────────┤
│                                │
│          ┌──────────┐          │
│          │          │          │
│          │  VÍDEO   │          │  visor: flex-1 (mín. 38dvh)
│          │  9:16    │          │  toc = play/pausa
│          │ [subtít.]│          │
│          └──────────┘          │
│                                │
├────────────────────────────────┤
│ 0:12,4 / 0:48   ◀◀  ▶  ▶▶  9:16▾│ 48  transport
├────────────────────────────────┤
│ 0:10      │0:12      0:14      │ 18  regle
│ ▓▓▓▓▓▓▓▓▓▓│▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│ 40  vídeo + parlants
│ ▁▃▅▇▅▃▁▂▅▇│▇▅▃▂▁▃▅▇▅▃▂▁▃▅▇▅▃▁▂▃│ 32  àudio
│ [AQUEST PR│ESSUPOST] [DEIXA FO…│ 22  subtítols
│           ▲ (capçal fix al centre)│
├────────────────────────────────┤
│ ✂     ⇔     ¶     Aa    ⌖   ▭ …│ 64 + safe-area  barra d'eines
│Retalla Amplia Text Subt. Enq. Rètol│
└────────────────────────────────┘
```

- Contenidor: `fixed inset-0 z-[100] flex flex-col bg-slate-950 h-[100dvh]`.
- **Barra superior** `h-48 px-8 flex items-center gap-4 bg-slate-900 border-b border-slate-800`: `X` (`IconButton size={40}`, "Tanca l'editor"), títol `text-[13px] font-semibold truncate flex-1` (tocar-lo obre un full per reanomenar), Desfés/Refés `size={40}`, "Exporta" `h-[36px] px-12` primari.
- **Visor**: `flex-1 min-h-[38dvh] flex items-center justify-center p-8`. El marc s'ajusta a l'alçada disponible. Tocar = play/pausa (icona central transitòria 48 px `bg-black/50 rounded-full` que s'esvaeix en 400 ms). Doble toc a la meitat esquerra/dreta = −/+ 2 s (onada `bg-white/10` de 300 ms). Pinça dins el visor **només** quan l'eina Enquadra és activa.
- **Transport** `h-48 px-8 flex items-center gap-4 border-t border-slate-800 bg-slate-900`: temps (`text-[12px] tabular-nums`), −1 s, **Play** `w-[44px] h-[44px] rounded-full bg-white text-slate-950`, +1 s, i a la dreta un selector de format compacte "9:16 ▾" (`h-[32px] px-10 rounded-small bg-slate-800 text-[12px] font-semibold`) que obre un full amb les 4 variants.
- **Línia de temps compacta** (`h-[124px]`, vegeu §7.8): el **capçal és fix al centre** i el material llisca per sota (convenció CapCut/InShot: amb el polze s'arrossega el vídeo, no una agulla de 2 px).
- **Barra d'eines** `h-[64px] pb-[env(safe-area-inset-bottom)] bg-slate-900 border-t border-slate-800 overflow-x-auto hide-scrollbar flex gap-2 px-6`. Cada eina: `min-w-[64px] h-[56px] flex flex-col items-center justify-center gap-4 rounded-small text-slate-400 active:bg-white/10`, icona 20 px, etiqueta `text-[10px] font-medium`. Activa: `text-white` + punt `w-[4px] h-[4px] rounded-full bg-sky-400` a sota.

Eines (ordre, de més a menys freqüent): **Retalla** (`Scissors`), **Amplia** (`UnfoldHorizontal`), **Text** (transcripció, `FileText`), **Subtítols** (`Captions`), **Enquadra** (`Crop`), **Rètol** (`PanelBottom`), **Títol** (`Heading`), **Marca** (`Stamp`), **Àudio** (`AudioLines`), **Velocitat** (`Gauge`).

### 6.2 Fulls inferiors (no modals)

Cada eina obre un **full inferior no modal** (`EinaFull`) que tapa la línia de temps i la barra d'eines però **deixa el visor visible i interactiu**:

```
fixed inset-x-0 bottom-0 z-[110] bg-slate-900 rounded-t-[16px] border-t border-slate-700
shadow-[0_-8px_30px_rgba(0,0,0,0.5)] pb-[env(safe-area-inset-bottom)]
animació: translate-y 200ms cubic-bezier(0.2,0.8,0.2,1), motion-reduce: cap
```

- Nansa `w-[36px] h-[4px] rounded-full bg-slate-600 mx-auto mt-8`.
- Capçalera `h-48 px-16 flex items-center`: títol `text-[15px] font-semibold`, a la dreta "Fet" (`text-[14px] font-semibold text-sky-300 h-[40px] px-12`).
- **Punts d'ancoratge**: 44 dvh (per defecte; el visor es redueix i queda a sobre) i 88 dvh (Text i Subtítols > Edita el text; el visor es redueix a una tira de 16:9 de 30 dvh o s'amaga amb un botó "Mostra el vídeo"). Arrossegar la nansa canvia d'ancoratge; avall per sota del 25 % tanca.
- Les eines que necessiten la línia de temps (Retalla, Amplia) **no** obren full: substitueixen la barra d'eines per una **barra contextual** (`h-[64px]`) i la línia de temps passa a mode retall (vegeu §7.8). Barra contextual de Retalla: `[−0,1 s] [Entrada aquí] [Sortida aquí] [+0,1 s]` + "Fet". Botons `h-[44px] min-w-[64px]`.

### 6.3 Tauleta (768–1023 px)

Mateix esquema que mòbil, però el full inferior passa a ser un **panell lateral dret** de 320 px si l'amplada ≥ 900 px en horitzontal (`lg:` no s'aplica; detectar amb `matchMedia("(min-width: 900px) and (orientation: landscape)")`).

---

## 7. Línia de temps

### 7.1 Model visual del temps

Tres franges sobre l'eix del ple:

```
 ◄── no descarregat ──►◄─ recuperable ─►◄──── TALL ACTIU ────►◄─ recuperable ─►◄── no descarregat ──►
   (fosc, discontinu)    (ratllat, 40 %)   (opac, mànecs ambre)   (ratllat, 40 %)
                          ┊ tall original (línia ambre discontínua a l'inici i al final enviats des de Plens)
```

- **Tall actiu** = el que s'exportarà (entre mànecs).
- **Tall original** = el que es va enviar des de Plens; marcat amb dues línies `border-l border-dashed border-amber-300/70` i, al regle, l'etiqueta `text-[9px] text-amber-200/80` "Original". Doble clic sobre l'etiqueta: "Torna al tall original".
- **Recuperable** = material ja descarregat fora del tall actiu (el servidor descarrega, per defecte, **±30 s** de marge a banda i banda del tall original). Es pot arrossegar un mànec cap a dins sense esperar.
- **No descarregat** = més enllà. Als extrems visibles hi ha un botó **"＋ 30 s"** (`h-[28px] px-10 rounded-small bg-slate-800 border border-dashed border-slate-600 text-[11px] font-semibold text-slate-300 hover:border-sky-400 hover:text-white`, icona `ChevronsLeft`/`ChevronsRight`): "Recupera 30 s anteriors" / "Recupera 30 s posteriors". En clicar-lo, la franja corresponent mostra un **progrés en línia** (`bg-sky-500/20` que s'omple d'esquerra a dreta + text "Descarregant 0:30 anteriors… 45 %") i es pot continuar editant. Si s'arrossega un mànec fins a l'extrem del material, apareix un globus: "Arriba al límit del que s'ha descarregat. [Recupera 30 s més]".

### 7.2 Pistes (escriptori)

| Pista | Alçada | Contingut | Capçal de pista (96 px) |
|---|---|---|---|
| Regle | 24 px | Marques i temps relatius al clip (`0:00` a l'entrada) i, en hover, temps del ple en `title` ("1:23:45 al ple"). Ticks: majors `h-[8px] bg-slate-500`, menors `h-[4px] bg-slate-700`; etiquetes `text-[10px] text-slate-400 tabular-nums`. | — |
| V1 Vídeo | 56 px | Tira de fotogrames (sprite del servidor) en `rounded-[4px]`; si no hi és, `bg-slate-800` amb el nom del parlant. | "Vídeo" + `Eye` |
| Parlants | 20 px | Blocs per torn, color del grup (`colorDeGrup`), `rounded-[3px]`, nom `text-[10px] font-semibold` en color de text contrastat (`textSobreColor` de `components/parlament/ui/badges.tsx`) si el bloc fa ≥ 60 px. Parlant no identificat: `bg-slate-600`. | "Parlants" |
| A1 Àudio | 48 px | Forma d'ona (pics del servidor) `fill-sky-300/70` dins el tall, `fill-slate-500/50` fora. Silencis detectats ombrejats `bg-slate-950/40` amb icona `VolumeX` 10 px si fan ≥ 24 px. Línia de volum (si s'ajusta) `stroke-amber-300`. | "Àudio" + `Volume2` (mut) |
| Subtítols | 28 px | Blocs per frase/línia `bg-slate-700 rounded-[4px] text-[10px] text-slate-100 px-4 truncate`; seleccionat `bg-sky-500/30 ring-1 ring-sky-400`. Vores arrossegables (canvien temps del subtítol). | "Subtítols" + `Eye` |
| Gràfics | 24 px | Blocs per capa (Rètol `bg-violet-500/30`, Títol `bg-teal-500/30`, Logo, Barra de progrés) amb icona 10 px i nom. Arrossegables i redimensionables. | "Gràfics" + `Eye` |
| Enquadrament | 16 px (només si hi ha punts clau) | Rombes `w-[9px] h-[9px] rotate-45 bg-sky-300` als punts clau; línia que els uneix. | "Enquadrament" |

Capçal de pista: `w-[96px] shrink-0 px-8 flex items-center gap-4 text-[11px] font-medium text-slate-400 border-r border-slate-800 bg-slate-900`. Les pistes: `border-b border-slate-800/70`.

### 7.3 Capçal de reproducció

- Línia `absolute top-0 bottom-0 w-[2px] bg-white pointer-events-none z-20` amb cap al regle: pentàgon `w-[12px] h-[14px] bg-white` (clip-path) i, en arrossegar, globus `text-[11px] font-semibold tabular-nums bg-white text-slate-950 rounded-[4px] px-4` amb el temps.
- Clicar al regle o a una zona buida d'una pista = moure el capçal. Arrossegar al regle = `scrub` (amb so a velocitat 1× si "Escolta en arrossegar" és actiu, per defecte desactivat).
- `role="slider" aria-label="Posició de reproducció" aria-valuetext="0:12,4 de 0:48,4"`.
- Durant la reproducció, la vista segueix el capçal (pàgina a pàgina, no contínua, per estalviar marejos); si l'usuari fa scroll manual, es deixa de seguir fins al proper play.

### 7.4 Mànecs de retall

- Forma: claudàtor `[` / `]` d'amplada visible 10 px, alçada de totes les pistes de contingut, `bg-amber-400 rounded-l-[4px]` (entrada) / `rounded-r-[4px]` (sortida), amb dues línies de grip `w-[2px] h-[12px] bg-slate-950/50`. A dalt i a baix, la zona activa queda enquadrada per `border-y-2 border-amber-400`.
- Zona d'impacte: 24 px a escriptori, 44 px a mòbil (pseudo-element transparent).
- En arrossegar: globus a sobre del mànec `bg-amber-400 text-slate-950 text-[11px] font-semibold tabular-nums rounded-[4px] px-6 py-2` amb "Entrada 0:58,2 (−4,2 s)" i, a sota del regle, la **paraula de tall** en directe: "…per això | Aquest pressupost…" (`text-[11px] text-slate-300 bg-slate-800 px-6 py-2 rounded-[4px]`), per saber si tallem enmig d'una paraula.
- Si el tall queda **enmig d'una paraula o d'una frase**, el mànec mostra un avís discret: icona `AlertTriangle` 10 px `text-amber-200` a dalt + a l'inspector "La sortida talla una frase. [Ajusta al final de la frase]".
- Accessibilitat: cada mànec és `role="slider"` amb `aria-label="Entrada del tall"` / `"Sortida del tall"`, `aria-valuetext="1:23:41,2 al ple; 4,2 s abans del tall original"`; amb focus, ←/→ ±0,1 s, `Shift` ±1 s, `Alt+←/→` a la paraula anterior/següent.

### 7.5 Imantació (snapping)

- Objectius, per ordre de prioritat: **límits de paraula** (si hi ha temps per paraula), **límits de segment/frase**, **inici/final de torn**, **capçal**, **tall original**, **inici/final d'un silenci**.
- Llindar: 8 px a escriptori, 14 px a mòbil.
- Feedback: línia vertical `w-px bg-sky-400` a tota l'alçada durant 300 ms + vibració `navigator.vibrate?.(8)` (mòbil) en cada encaix; en creuar el tall original, `vibrate(15)`.
- `Alt` (o `Option`) mantingut desactiva la imantació temporalment; botó `Magnet` a la barra de la línia de temps (tecla `N`) la desactiva de forma persistent (`aria-pressed`).

### 7.6 Barra de la línia de temps (escriptori, 32 px) i panell Retall

Barra: `h-[32px] px-8 flex items-center gap-4 border-b border-slate-800 bg-slate-900`:
- Esquerra: `Magnet` (imantació), `Scissors` "Divideix al capçal" (`S`), `Trash2` "Elimina la selecció" (`Supr`; fa un tall intern — "ripple"), `Wand2` "Elimina silencis…" (obre popover §12).
- Centre: temps del capçal `text-[12px] font-semibold tabular-nums`.
- Dreta: zoom `ZoomOut` · lliscador `w-[120px]` · `ZoomIn` · "Ajusta" (`Shift+Z`, encaixa el tall + 10 % de marge).

**Talls interns**: si l'usuari elimina un fragment del mig (p. ex. una interrupció), el tall actiu queda partit en dos blocs units amb una marca `w-[2px] bg-red-400` i una icona `Scissors` 10 px a la unió; el fragment eliminat no es veu (ripple) però al regle hi ha un triangle `text-red-300` clicable que ofereix "Recupera el fragment eliminat (3,2 s)".

**Panell Retall** (inspector):
- Entrada / Sortida / Durada: camps numèrics amb arrossegament (§5.4), format `m:ss,d` relatiu a l'inici del material; sota cada camp `text-[11px] text-slate-400` "1:23:41,2 al ple". Botó `Crosshair` "Posa-la al capçal" (I / O).
- "Torna al tall original" (`RotateCcw`, botó fantasma) si s'ha modificat.
- **Amplia el tall**: dues files "Inici" i "Final" amb botons `[−10 s] [−1 s] [+1 s] [+10 s]` (`h-[30px] px-8 rounded-small bg-slate-800 text-[12px] tabular-nums`). Si cal material no descarregat, el botó porta `CloudDownload` 12 px i en clicar dispara la recuperació (§7.1).
- Interruptor **"Ajusta a frases completes"** (per defecte actiu): en moure entrada/sortida amb els botons, s'encaixa al límit de frase més proper.
- Indicador de durada recomanada: `text-[11px]` "0:48 · bona durada per a Reels i Shorts" (`text-emerald-300`) / "2:40 · llarg per a xarxes: prova de deixar-lo per sota de 90 s" (`text-amber-200`). Llindars configurables.

### 7.7 Zoom i desplaçament (escriptori)

- Zoom de 2 px/s (vista de 10 min) a 400 px/s (nivell de fotograma). `Ctrl+roda` o pinça del trackpad = zoom centrat al cursor; roda vertical = scroll horitzontal; `+`/`−`; `Shift+Z` ajusta.
- Scroll horitzontal amb barra pròpia `h-[8px]` a sota que mostra el mapa del material (mini-mapa: tall actiu en ambre, vista en `bg-white/20`).

### 7.8 Línia de temps a mòbil

- 3 pistes: Vídeo+Parlants (40 px, la banda de parlant és una vora inferior de 4 px de color de grup), Àudio (32 px), Subtítols (22 px). Les pistes Gràfics i Enquadrament s'editen des de les seves eines.
- **Capçal fix al centre** (`left-1/2 w-[2px] bg-white`) amb temps a sobre; arrossegar horitzontalment amb un dit desplaça el material (amb inèrcia; `scroll-snap` no). Pinça amb dos dits = zoom (centrat al capçal), amb vibració suau en arribar als límits.
- **Mode Retalla** (eina activa): el tall actiu s'emmarca amb mànecs ambre de 16 px visibles i 44 px d'impacte; arrossegar un mànec el mou (el material no llisca mentre s'arrossega un mànec). Barra contextual: "Entrada aquí" / "Sortida aquí" posen el mànec al capçal (gest d'una mà: llisca fins al moment i prem el botó). Els botons ±0,1 s permeten ajust fi.
- **Mode Amplia**: la vista es fa enrere (zoom per veure ±60 s), els trams recuperables es ressalten i apareixen dos botons grans a la barra contextual: "＋ Abans" i "＋ Després" (`h-[44px] flex-1`), cadascun amb submenú de 5 s / 10 s / 30 s; i "Torna a l'original".
- Tocar un bloc de subtítol selecciona i obre l'edició ràpida del text (full 44 dvh).

---

## 8. Transcripció sincronitzada

### 8.1 Disseny

```
┌ TRANSCRIPCIÓ ─────────────── 🔍 ✎ ┐
│ ● Alcaldessa · 1:23:30            │  ← fora del tall: slate-500
│   …passem al punt següent.         │
│ ● Marta Puig · PSC · 1:23:41       │  ← capçalera de torn
│   ┊Aquest pressupost deixa fora    │  ← dins del tall: slate-100
│   els barris del nord, i ho        │
│   [diem] clarament: no hi ha cap…  │  ← paraula actual: bg-sky-400/25 text-white rounded-[3px]
│   …moltes gràcies.┊                │
│ ● Alcaldessa · 1:24:36            │  ← recuperable: slate-400 ratllat
└────────────────────────────────────┘
```

- Contenidor `px-14 py-10 space-y-14 text-[14px] leading-[1.7]`.
- Capçalera de torn: `flex items-center gap-6 text-[11px] font-semibold text-slate-300` + quadrat de grup `w-[8px] h-[8px] rounded-[2px]` (mateix patró que `PleVisor` ~l. 986) + temps `tabular-nums text-slate-500`.
- Paraules: `span` amb `data-t` (inici). Estats: **dins del tall** `text-slate-100`; **paraula actual** `bg-sky-400/25 text-white rounded-[3px] -mx-1 px-1`; **ja dita** dins del tall `text-slate-300`; **fora del tall però descarregada** `text-slate-500`; **eliminada amb tall intern** `line-through decoration-red-400/70 text-slate-500`. Marques de tall `┊` com a `span` `inline-block w-[2px] h-[1em] bg-amber-400 align-[-2px] mx-2`.
- La paraula actual es manté visible amb scroll suau (respectant `prefers-reduced-motion`), excepte si l'usuari ha fet scroll en els darrers 4 s (botó flotant "Torna al capçal" `h-[28px] rounded-pill bg-slate-800 text-[11px]`).

### 8.2 Interaccions

- **Clic a una paraula** → el capçal hi salta (no reprodueix si estava en pausa).
- **Seleccionar text** (arrossegar o `Shift+clic`) → barra flotant sobre la selecció (`bg-slate-800 rounded-small shadow-[0_8px_30px_rgba(0,0,0,0.5)] p-4 flex gap-2`, botons `h-[30px] px-8 text-[12px]`):
  - **"Defineix el tall"** (`Scissors`): entrada = inici de la primera paraula, sortida = final de l'última (+ coixí de 0,25 s configurable).
  - **"Elimina del clip"** (`Trash2`): tall intern.
  - **"Crea una cita"** (`Quote`).
  - **"Copia"**.
- A mòbil, la selecció es fa amb **mantenir premut una paraula** (selecciona la paraula, vibració 10 ms) i després arrossegar els dos tiradors natius o, millor, tocar una segona paraula (mode "tria fins aquí": banner `h-[40px] bg-sky-500/15 text-sky-100 text-[12px]` "Toca l'última paraula del tall" amb "Cancel·la"). Les accions apareixen a la barra contextual inferior (no flotant, per al polze).
- **Mode edició** (`Pencil`, "Edita el text dels subtítols"): les paraules del tall esdevenen editables (contentEditable per frase, `bg-slate-800/60 rounded-[4px] outline-none focus:ring-1 focus:ring-sky-400`). **Edita els subtítols del clip, no la transcripció del ple**; nota sota la capçalera: `text-[11px] text-slate-400` "Els canvis només afecten aquest clip."
- Cerca dins la transcripció (`Ctrl+F` quan el focus és a l'editor): mateix comportament que a `PleVisor` (recompte, ↑/↓).

---

## 9. Subtítols: inspector i plantilles

### 9.1 Panell Subtítols

```
SUBTÍTOLS                        [● Actius]
─────────────────────────────────────────
PLANTILLA
┌──────┐ ┌──────┐ ┌──────┐
│KARAO │ │ CAIXA│ │CONTOR│     targetes 3 columnes (escriptori) / scroll horitzontal (mòbil)
│ KE   │ │      │ │  N   │
└Karaoke┘└Caixa ┘└Contorn┘
┌──────┐ ┌──────┐
│Edito-│ │minim │
└Editorial└Mínim┘
─────────────────────────────────────────
POSICIÓ      [Dalt][Mig][Baix]    Desplaçament ━━━●━━  72 %
MIDA         [S][M][L][XL]        ━━━━●━  5,5 %
LÍNIES       [1][2]   Paraules per línia ━●━━ 4
MAJÚSCULES   [○]
RESSALTAT    ● ● ● ● ◐ (color del grup)       (només Karaoke)
ANIMACIÓ     [Cap][Apareix][Pop][Paraula a paraula]
─────────────────────────────────────────
TEXT                               [Edita el text]
0:00,0  Aquest pressupost deixa
0:01,8  fora els barris del nord
…
```

- Interruptor principal "Subtítols" a la capçalera (`role="switch"`).
- **Targetes de plantilla**: `aspect-[9/16]` (o la proporció activa) `w-full rounded-small bg-slate-800 overflow-hidden ring-1 ring-slate-700`, amb un fotograma real del clip com a fons (o `bg-slate-700`) i el text d'exemple "AQUEST PRESSUPOST" renderitzat amb l'estil real. Seleccionada: `ring-2 ring-sky-400`. Nom a sota `text-[11px] font-medium text-slate-300 mt-4`. `role="radiogroup"`.
- Tots els canvis són instantanis al visor.
- **Llista de text**: cada bloc és una fila `grid grid-cols-[56px_1fr_auto] gap-8 py-6 border-b border-slate-800/70`: temps (`text-[11px] tabular-nums text-slate-400`, clicable → salta), text editable (`textarea` d'una línia auto-alçada, `bg-transparent hover:bg-white/5 focus:bg-slate-800 rounded-[4px] px-4`), i menú `···` (Divideix aquí · Uneix amb el següent · Elimina). El bloc actual té `bg-sky-400/10`.
- Avisos: "Hi ha 2 línies que no caben: s'han partit automàticament." (`text-amber-200`, només si es força 1 línia).

### 9.2 Plantilles de subtítols

Mides relatives a l'**alçada del vídeo final** (H). Exemple per a 9:16 (H = 1920 px) i 16:9 (H = 1080 px). Font per defecte: la de la marca (§16.3); si no n'hi ha, **Inter** (pesos 500/600/700/800/900) incrustada al servidor de render i servida també al client per a una previsualització fidel. Contorn = `-webkit-text-stroke` a la previsualització i `BorderStyle=1` / `Outline` d'ASS al render.

| # | Nom | Font / pes | Mida (H) | Text | Contorn / ombra | Fons | Línies / paraules | Animació | Ús |
|---|---|---|---|---|---|---|---|---|---|
| 1 | **Karaoke** | Inter 900, majúscules, interlletratge −0,01 em | 6,5 % (125 px a 9:16; 70 px a 16:9) | Blanc #FFFFFF; **paraula activa** en color de ressaltat (per defecte #FACC15, o el color del grup) i escala 1,08 | Contorn negre 0,09 em + ombra 0 0,04 em 0 rgba(0,0,0,0.6) | Cap | 1–2 línies, 2–4 paraules per línia | Paraula a paraula | Reels/TikTok, opció per defecte a 9:16 |
| 2 | **Caixa** | Inter 700, frase normal | 5 % (96 px / 54 px) | Blanc | Cap | Caixa rgba(2,6,23,0.82), farciment 0,28 em × 0,5 em, radi 0,22 em, una caixa per línia | 2 línies, fins a 32 caràcters | Apareix (fos 120 ms) | Llegibilitat màxima sobre fons atrafegats |
| 3 | **Contorn** | Inter 800, frase normal | 5,5 % (106 px / 60 px) | Blanc | Contorn negre 0,12 em + ombra 0 0,06 em 0,18 em rgba(0,0,0,0.7) | Cap | 2 línies, fins a 28 caràcters | Pop (escala 0,92→1, 120 ms) | Clàssic de xarxes |
| 4 | **Editorial** | Inter 600, frase normal | 4,5 % (86 px / 48 px) | #0D1B2A (text-primary de Clio) | Cap | Caixa blanca rgba(255,255,255,0.94), radi 0,18 em, farciment 0,3 em × 0,55 em, **barra esquerra** de 0,22 em amb el color del grup | 2 línies, fins a 36 caràcters | Apareix | Institucional, to sobri |
| 5 | **Mínim** | Inter 500, frase normal | 4 % (77 px / 43 px) | Blanc | Ombra 0 0,05 em 0,25 em rgba(0,0,0,0.85) | Cap | 2 línies, fins a 42 caràcters | Cap | 16:9 / YouTube / X, opció per defecte a 16:9 |

Posició per defecte: centre horitzontal; vertical **72 %** a 9:16 i 4:5 (per sobre de la zona d'interfície de Reels), **80 %** a 1:1, **86 %** a 16:9. Marge lateral mínim: 8 % de l'amplada.

---

## 10. Formats i reenquadrament

### 10.1 Formats

| Format | Nom a la UI | Sortida | Ús suggerit (text d'ajuda) |
|---|---|---|---|
| 9:16 | Vertical | 1080×1920 | Reels, TikTok, Shorts, Stories |
| 4:5 | Retrat | 1080×1350 | Feed d'Instagram i Facebook |
| 1:1 | Quadrat | 1080×1080 | Feed, LinkedIn |
| 16:9 | Horitzontal | 1920×1080 | YouTube, X, web |

Un clip pot tenir diverses **variants de format**; cada variant guarda el seu enquadrament (amb punts clau) i la posició de capes. Els subtítols, el text, el retall i el rètol es comparteixen. En crear una variant nova, l'enquadrament s'hereta centrat (o del 9:16 si ja existeix, escalat).

### 10.2 Panell "Format i enquadrament"

```
FORMAT          [9:16][4:5][1:1][16:9]
                ☑ 9:16  ☑ 16:9  ☐ 4:5  ☐ 1:1    ← "Variants a exportar"
─────────────────────────────────────────
ENQUADRAMENT    [Vista font | Vista resultat]
Posició X       ━━━━━●━━━  52 %     [Centra]
Posició Y       ━━━━●━━━━  50 %     (només si escala > 100 %)
Escala          ━●━━━━━━━  100 %
Fons            [Retalla ▸][Desenfocat][Color]   (només 16:9 dins 9:16, "encaixa sencer")
─────────────────────────────────────────
PUNTS CLAU      ◆ Afegeix al capçal      Transició [Suau][Tall]
  ◆ 0:04,2  X 38 %  ×1,0   [🗑]
  ◆ 0:21,0  X 61 %  ×1,2   [🗑]
```

- **Vista font** (per defecte quan l'eina és activa): el visor mostra el **16:9 sencer** amb la finestra del format destí. Zona exterior `bg-slate-950/70`; finestra `ring-2 ring-white` amb 4 cantonades `w-[14px] h-[14px] border-white border-t-2 border-l-2` (etc.), i una pastilla central de nansa `w-[28px] h-[28px] rounded-full bg-white/90 text-slate-950` amb `MoveHorizontal` (o `Move` si escala > 100 %). Línies de terços dins la finestra `border-white/20`. Arrossegar dins la finestra (o a qualsevol lloc del visor a mòbil) la mou; s'imanta al centre (vibració 8 ms). Pinça / roda = escala (100–250 %), la finestra s'encongeix.
- **Vista resultat**: el vídeo retallat de veritat (CSS `object-position` / `transform`), amb capes. Commutador `SegmentedControl` fosc dins el panell i tecla `V`.
- **Opció "Encaixa sencer"** (fons): mostra el 16:9 sencer dins el vertical amb fons desenfocat (mateix vídeo, `blur` 40 px, `brightness` 0,6), color de marca o negre. Útil per a plans amb dues persones.
- **Punts clau**: botó "Afegeix al capçal" (`Diamond`, drecera `Shift+K`). En moure l'enquadrament en un moment sense punt clau i si ja n'existeix algun, es crea automàticament un punt clau (indicat amb un toast intern de l'editor `text-[11px]` "Punt clau afegit a 0:12,4"). Transició entre punts: **Suau** (interpolació ease-in-out de 0,6 s abans del punt) o **Tall** (salt sec, com un canvi de pla). A la línia de temps, pista Enquadrament (§7.2).
- P2: "Segueix el parlant" (detecció automàtica de cares) com a botó desactivat amb l'etiqueta "Aviat".

### 10.3 Mòbil

L'eina **Enquadra** posa el visor en Vista font i converteix tota la superfície del visor en zona d'arrossegament (1 dit = moure, 2 dits = escalar). El full inferior (44 dvh) mostra: format (4 botons grans `h-[44px]`), "Centra", "Afegeix punt clau", interruptor "Encaixa sencer". Un botó flotant al visor `h-[32px] px-10 rounded-pill bg-black/60 text-[12px]` commuta "Vista font / Resultat".

---

## 11. Rètols, ganxo, marca, barra de progrés, intro/outro

### 11.1 Panell "Rètol i títol"

- **Rètol (lower third)**: interruptor; camps **Nom** (pre-omplert del regidor), **Càrrec** (pre-omplert, p. ex. "Regidora d'Hisenda"), **Grup** (pre-omplert amb el nom curt / sigles del grup; mostra el quadrat de color); plantilla (graella de 4, igual que §9.1); **Apareix a** 0:00,5 i **Durada** 4 s (per defecte), o "Tot el clip"; posició (Baix esquerra / Baix centre / Dalt esquerra).
- **Títol / ganxo**: interruptor; textarea (màx. 70 caràcters, comptador `text-[11px] tabular-nums`; ambre a partir de 60), plantilla (2), durada ("Tot el clip" per defecte o primers N s). Placeholder: "Ex.: «El pressupost oblida els barris del nord»". P1: botó "Suggereix" (IA) que proposa 3 ganxos a partir de la transcripció.

### 11.2 Plantilles de rètol

Mides relatives a H. Font de la marca o Inter.

| # | Nom | Estructura | Especificació |
|---|---|---|---|
| 1 | **Barra de grup** (per defecte) | `▌ Marta Puig` / `▌ Regidora d'Hisenda · PSC` | Caixa blanca rgba(255,255,255,0.96), radi 0,15 em, farciment 0,45 em × 0,7 em; barra vertical esquerra 0,28 em en color del grup. Nom: Inter 700, 3,2 % H, #0D1B2A. Línia 2: Inter 500, 2,2 % H, #6B7A8D. Posició: 6 % del marge esquerre, 22 % des de baix a 9:16 (per sobre dels subtítols si col·lisionen: l'editor desplaça els subtítols i avisa). Entrada: desplaçament 0,4 em des de l'esquerra + fos, 250 ms. |
| 2 | **Pastilla** | `(●foto) Marta Puig  [PSC]` | Pastilla rgba(2,6,23,0.85), radi complet, farciment 0,3 em × 0,8 em; avatar circular 4,2 % H (foto del regidor o inicials sobre el color del grup); nom Inter 700 2,8 % H blanc; xip de sigles amb fons del color del grup, text contrastat, Inter 800 1,9 % H. |
| 3 | **Editorial** | `MARTA PUIG` / `────` / `REGIDORA D'HISENDA · PSC` | Sense caixa; ombra 0 0,05 em 0,3 em rgba(0,0,0,0.7). Nom Inter 800 majúscules 3,6 % H blanc; filet 0,12 em × 2,4 em del color del grup; línia 2 Inter 600 majúscules 1,8 % H, interlletratge 0,12 em, rgba(255,255,255,0.85). |
| 4 | **Mínim** | `Marta Puig · PSC` | Inter 600 2,4 % H blanc, ombra com Mínim de subtítols; dalt a l'esquerra 5 %/5 %. Per a 16:9. |

### 11.3 Plantilles de títol / ganxo

| Nom | Especificació |
|---|---|
| **Titular** | Caixa blanca, radi 0,2 em, farciment 0,35 em × 0,6 em, Inter 800 5 % H #0D1B2A, màx. 3 línies, centrat, a 10 % des de dalt (a 9:16; fora de la zona segura superior de 14 % → s'avisa i es col·loca a 15 %). |
| **Etiqueta de grup** | Pastilla amb el color del grup, Inter 800 majúscules 3,4 % H, text contrastat, interlletratge 0,04 em; dalt al centre. |

### 11.4 Panell "Marca"

- **Logo**: selector de la biblioteca de marca (municipi / grup del regidor, per defecte el del grup), posició (4 cantonades, botons-icona en graella 2×2 `w-[36px] h-[36px]`), mida (6–16 % de l'amplada), opacitat (40–100 %). P1: "Només al final".
- **Barra de progrés**: interruptor; posició Dalt/Baix; gruix 0,5–1,2 % H; color (grup / marca / blanc). Previsualització en directe.
- **Intro / outro**: selector de targetes de la marca ("Cap", "Targeta del grup 2 s", vídeo pujat) amb miniatura `aspect-[9/16] w-[72px]`; durada mostrada. Afegeixen blocs a la pista Gràfics/Vídeo (grisos, no editables aquí).
- **Fosa**: entrada / sortida a negre (0 / 0,3 / 0,6 / 1 s), comú per a vídeo i àudio.

---

## 12. Àudio, velocitat, silencis i foses

Panell **Àudio**:
- **Volum** lliscador 0–200 % (marca a 100 %).
- **Normalitza el volum** (interruptor, actiu per defecte; text d'ajuda "Iguala el volum perquè se senti bé al mòbil").
- **Redueix el soroll de la sala** (interruptor, P1).
- **Elimina silencis**: botó "Analitza silencis" → llista amb el resultat "6 silencis · 4,8 s en total" i lliscador "Silencis més llargs de 0,6 s" + "Deixa 0,15 s de coixí". Previsualització a la pista d'àudio (zones a eliminar `bg-red-500/20` ratllades). Botó primari "Elimina 6 silencis" (crea talls interns, desfer en un sol pas).
- **Silencia el clip** (mut total, per posar-hi música P2).
- **Velocitat d'exportació**: `SegmentedControl` 1× · 1,1× · 1,25× · 1,5× (amb text d'ajuda "1,1× fa més àgil un discurs sense que es noti"). La durada final s'actualitza a tot arreu ("0:48 → 0:44 a 1,1×").

A mòbil, **Velocitat** és una eina pròpia de la barra (full de 44 dvh amb 4 botons grans) i **Àudio** conté la resta.

---

## 13. Exportació i descàrrega

### 13.1 Panell Exporta (inspector) / full "Exporta" (mòbil)

```
EXPORTA
Variants          ☑ 9:16 Vertical · 1080×1920
                  ☑ 16:9 Horitzontal · 1920×1080
                  ☐ 4:5   ☐ 1:1
Qualitat          [Estàndard][Alta]
Durada final      0:44 (1,1×) · ~12 MB per variant
Subtítols         Cremats al vídeo  ☐ i també fitxer .srt
─────────────────────────────────────────
⚠ El títol entra a la zona segura superior a 9:16.   [Mostra]
─────────────────────────────────────────
                       [ Exporta 2 vídeos ]
```

- Comprovacions prèvies (llista d'avisos, no bloquejants, `text-[12px]` amb icona ambre): tall enmig de frase, capes fora de la zona segura, clip > 90 s, subtítols no revisats ("Encara no has revisat el text dels subtítols"). Error bloquejant (vermell): cap variant triada.
- Botó: `w-full h-[40px]` primari, text "Exporta 1 vídeo" / "Exporta 2 vídeos".
- **Mentre renderitza**: el panell mostra una fila per variant (`JobRow`-like fosc): icona, "9:16 Vertical", fase en paraules, `BarraProgres` (`barCls="bg-indigo-400"`, pista `bg-white/10`), %, "queda ~40 s". Es pot continuar editant (els canvis posteriors marquen "Canvis sense exportar"). Botó fantasma "Cancel·la".
- **En acabar**: fila verda amb `Download` "Descarrega 9:16 · 11,8 MB" (botó secundari), `Copy` "Copia l'enllaç" (enllaç intern temporal), i "Veure a la Biblioteca". Toast global (fins i tot si l'usuari és a una altra pantalla de Clio): "Clip exportat: «Marta Puig — Aquest pressupost…»" amb acció **Descarrega**.
- **Error de render**: fila `bg-red-500/10 border-red-500/30` "No s'ha pogut renderitzar el 9:16: el servidor ha trigat massa." + "Torna-ho a provar" + "Copia el detall" (per a suport).

### 13.2 Descàrrega

`<a download>` amb nom `marta-puig_ple-2026-03_9x16.mp4` (vegeu `nomFitxer`). A iOS, si `download` no està suportat, s'obre en pestanya nova amb un avís de 1 línia "Mantén premut el vídeo i tria «Desa el vídeo»". P1: botó **Comparteix** (`navigator.share` amb el fitxer) a mòbil quan està disponible.

---

## 14. Menú contextual a la transcripció del ple

### 14.1 Activació

Al `TornItem` de `components/municipi/plens/PleVisor.tsx`:

| Entrada | Comportament |
|---|---|
| Clic dret (escriptori) | `onContextMenu` → `preventDefault()` i obre el menú a la posició del cursor. **Excepció**: `Shift+clic dret` deixa el menú natiu (per a "Inspecciona", corrector, etc.). Si hi ha text seleccionat dins el torn, el menú ofereix les accions sobre la selecció (§14.3). |
| Mantenir premut ~500 ms (mòbil) | `useLongPress(onLongPress, 500)` (hook existent del Drive, ja vibra 15 ms i cancel·la si el dit es mou > 10 px o fa scroll). Durant la pulsació, el torn mostra feedback progressiu: `bg-brand-light/60` que apareix amb `transition-colors duration-300` (així l'usuari sap que "està carregant" el gest). Obre el menú en **full inferior**. |
| Teclat | Amb focus dins el torn: tecla `ContextMenu` o `Shift+F10`. Cal que el `li` sigui focusable (`tabIndex={-1}` gestionat amb roving, o bé el botó `···` següent). |
| Botó visible `···` | `IconButton size={28}` `MoreHorizontal` a la dreta de la capçalera del torn (després del temps), `opacity-0 group-hover:opacity-100 focus-visible:opacity-100` a escriptori i **sempre visible però subtil** (`text-text-tertiary`) a `pointer: coarse`. És la via descobrible i accessible. `aria-label="Accions sobre la intervenció de Marta Puig a 1:23:41"`. |

Per evitar que el mantenir premut natiu de mòbil seleccioni text i obri la lupa: al `li`, `[-webkit-touch-callout:none] [@media(pointer:coarse)]:select-none`. (La còpia del text es manté amb l'opció "Copia el text".) A escriptori la selecció de text es conserva.

Descobribilitat (P1): la primera vegada que un usuari amb permís `altaveu` obre un ple amb vídeo, un consell dismissible sobre la transcripció: `rounded-card border border-brand/20 bg-brand-light/50 px-12 py-8 text-[12px]` amb `Megaphone` "Novetat: fes clic dret (o mantén premuda) una intervenció per crear-ne un clip per a xarxes." + "Entesos".

### 14.2 Contingut del menú

Escriptori (popover, estil de `DriveContextMenu`: `bg-surface border border-border rounded-card shadow-[0_10px_38px_-10px_rgba(13,27,42,0.25),0_4px_12px_-4px_rgba(13,27,42,0.10)] py-6 min-w-[280px]`, ítems `min-h-[34px] px-12 gap-12 text-[13px]`, drecera `kbd` a la dreta):

```
┌──────────────────────────────────────────────┐
│ (●MP) Marta Puig · PSC                        │  capçalera: avatar 24 + nom 12 semibold
│       1:23:41 – 1:24:33 · 52 s                │  meta 11 tertiary
├──────────────────────────────────────────────┤
│ 🎬 Genera clip per a xarxes…            C     │  ← primera, text-brand font-semibold
│ ≡+ Envia a la cua d'Altaveu                   │
│ ❝  Crea una cita…                             │
├──────────────────────────────────────────────┤
│ ▶  Reprodueix des d'aquí                      │
│ ⧉  Copia el text                              │
│ ❞  Copia com a cita                            │  «…» — Marta Puig (PSC), ple de 12/3/2026
│ 🔗 Copia l'enllaç a aquest moment              │  enllaç a Clio (ple + t)
│ ▷  Copia l'enllaç de YouTube a aquest moment   │
├──────────────────────────────────────────────┤
│ ☑  Selecciona aquest torn                      │  (només amb permís d'edició; entra al mode selecció)
└──────────────────────────────────────────────┘
```

| Ítem | Icona lucide | Visible si | Resultat |
|---|---|---|---|
| Genera clip per a xarxes… | `Clapperboard` | `can("altaveu","EDIT")` i el ple té vídeo | Obre el modal ràpid (§15) |
| Envia a la cua d'Altaveu | `ListPlus` | ídem | Crea el clip amb el tall per defecte (±10 s) i format 9:16; toast "Afegit a la cua d'Altaveu" amb acció **Obre**; mentre es crea, l'ítem del menú no cal (el menú es tanca). |
| Crea una cita… | `Quote` | `can("altaveu","EDIT")` | Va a l'editor de cita amb el text (o la selecció) |
| Reprodueix des d'aquí | `Play` | sempre | `onSeek(torn.start)` |
| Copia el text | `Copy` | sempre | `copiaText` + toast "Text copiat" |
| Copia com a cita | `TextQuote` | sempre | Text formatat amb autoria i data |
| Copia l'enllaç a aquest moment | `Link2` | sempre | URL del ple a Clio amb `?t=…` |
| Copia l'enllaç de YouTube a aquest moment | `Youtube` | ple amb vídeo | `youtubeCanonicalUrl` + `&t=…s` |
| Selecciona aquest torn | `ListChecks` | permís d'edició dels plens | Activa `modeSeleccio` amb el torn |

Mòbil (full inferior, mateix estil que el `sheet` de `DriveContextMenu`): `rounded-t-[20px]`, nansa, capçalera amb avatar 40 px + nom `text-[15px] font-semibold` + meta; ítems `min-h-[52px] px-20 gap-16 text-[15px]`, icones 20 px; **primer ítem destacat** com a botó ample: `mx-16 my-8 h-[48px] rounded-card bg-brand text-white text-[15px] font-semibold` "Genera clip per a xarxes"; botó final "Cancel·la" (`h-[48px] text-text-secondary`). `pb-[max(12px,env(safe-area-inset-bottom))]`.

Proposta de component: generalitzar `DriveContextMenu` en un `ContextMenu` genèric (`components/ui/ContextMenu.tsx`) amb `variant: "popover" | "sheet"`, `header`, `groups: ItemMenu[][]`, i reutilitzar-lo aquí. Si no es vol tocar el Drive, crear `components/municipi/plens/TornContextMenu.tsx` copiant-ne el patró (focus al primer ítem, ↑/↓, `Esc`, clic fora).

### 14.3 Amb text seleccionat

Si l'usuari ha seleccionat text dins el torn abans del clic dret, la capçalera diu "Selecció · 14 paraules" i els tres primers ítems passen a ser: **"Genera clip d'aquest fragment…"** (el tall per defecte s'ajusta als temps de la selecció ±2 s), **"Crea una cita amb la selecció…"**, **"Copia la selecció"**.

---

## 15. Modal ràpid "Genera clip per a xarxes"

### 15.1 Decisions

- **Selector de format**: control segmentat de dues opcions amb icona i proporció — **"Mòbil · 9:16"** (`Smartphone`) | **"Escriptori · 16:9"** (`Monitor`). No un switch: són dues opcions amb nom, no un "activat/desactivat", i el segmentat comunica millor quina és la seleccionada. Per defecte, **9:16** (és l'ús principal) i es recorda l'última elecció (`localStorage`).
- **Previsualització amb l'iframe de YouTube** (no es pot retallar el fotograma): sobre el 16:9 sencer, una **capa d'interacció** que cobreix l'iframe. A 9:16, la capa enfosqueix l'exterior del retall i mostra una finestra arrossegable. Aquesta capa intercepta els clics, de manera que el modal porta **controls de transport propis** (l'iframe sense controls).
- **Escenari fosc** (`bg-slate-950`) dins un modal clar.
- Tot l'estat (tall, format, posició X del retall, subtítols) es passa tal qual a l'editor si es tria "Obre a l'editor".

### 15.2 Escriptori (modal de 960 px)

`ClipRapidDialog`: no es pot fer amb `Modal` tal qual (amplada i peu fix), però en reutilitza l'estil: overlay `fixed inset-0 z-[200] bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-16`; panell `w-full max-w-[960px] max-h-[92vh] bg-surface rounded-[16px] shadow-2xl border border-border flex flex-col overflow-hidden`.

```
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ Clip per a xarxes                                                                 ✕  │ capçalera 56
│ (●MP) Marta Puig · PSC · Ple ordinari de març 2026                                    │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ ┌────────────────────────────────────────────────────────────┐  FORMAT               │
│ │▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓┌──────────┐▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│  [📱 Mòbil 9:16]       │
│ │▓▓▓▓▓ (enfosquit) ▓▓│          │▓▓▓▓▓▓ (enfosquit) ▓▓▓▓▓▓│  [🖥 Escriptori 16:9]  │
│ │▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│  ( ⇔ )   │▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│                       │
│ │▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│ subtítol │▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│  Arrossega el requadre │
│ │▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓└──────────┘▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│  per enquadrar qui     │
│ └────────────────────────────────────────────────────────────┘  parla.  [Centra]     │
│  ▶  1:23:41 / 0:52 del clip     [⟳ Escolta el tall]            ───────────────────── │
│ ─────────────────────────────────────────────────────────────  SUBTÍTOLS      [● ]   │
│  1:22:40         1:23:30 ┊       1:24:00        ┊ 1:24:43       Estil [Karaoke ▾]     │
│  ░░░░░░░░░░░░░░░[▓▓▓▓▓▓▓▓│▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│▓▓]░░░░░░░░░  ───────────────────── │
│  ░Alcaldessa░░░░[░░░│████ Marta Puig ██████████│░Alc]░░░░░░░░   Durada  1:12          │
│  Comença: «…passem al punt següent. Aquest pressupost…»         ✓ Bona durada        │
│  Acaba: «…moltes gràcies.»  [−10 s][+10 s] a cada extrem                              │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ Pots tancar: t'avisarem quan estigui llest.    [Obre a l'editor]   [⤓ Exporta]        │ peu 64
└──────────────────────────────────────────────────────────────────────────────────────┘
```

**Capçalera** `px-20 pt-16 pb-12 border-b border-border`: títol `text-[16px] font-bold` "Clip per a xarxes"; sota, fila meta amb `AvatarRegidor size={20}` + nom (`text-[12px] font-semibold`) + "· PSC · Ple ordinari de març 2026" (`text-[12px] text-text-secondary`). `IconButton` tancar.

**Cos** `grid grid-cols-[minmax(0,1fr)_260px] gap-20 px-20 py-16 overflow-y-auto`:

**Columna esquerra**:

1. **Escenari** `relative rounded-card overflow-hidden bg-slate-950 aspect-video`:
   - `YoutubePlayer` (amb `controls=0`, vegeu §22).
   - **Capa d'interacció** `absolute inset-0 z-10 cursor-grab active:cursor-grabbing touch-none` (en 16:9: `cursor-pointer`, clic = play/pausa).
   - **Màscara 9:16**: amplada del retall = `alçada × 9/16` = **31,64 %** de l'amplada de l'escenari. Dues bandes `absolute inset-y-0 bg-slate-950/72` a esquerra i dreta (amplades calculades amb `left = cropX`); finestra `absolute inset-y-0 ring-2 ring-white shadow-[0_0_0_1px_rgba(0,0,0,0.4)]` amb línies de terços `border-white/25`; a dins, al centre, pastilla de nansa `w-[32px] h-[32px] rounded-full bg-white/90 text-slate-950 shadow flex items-center justify-center` amb `MoveHorizontal` 16 px. Transició de la màscara quan es canvia de format: `transition-[left,width] duration-200` (`motion-reduce:transition-none`).
   - **Simulació de subtítols** dins la finestra (si estan actius): una línia d'exemple amb l'estil triat ("AQUEST PRESSUPOST") a 72 % d'alçada, sincronitzada amb la transcripció per segments (no per paraula), per comunicar on cauran.
   - Arrossegament: horitzontal, limitat als marges; imantació al centre (línia `w-px bg-sky-400` + `vibrate(8)`). Fletxes ←/→ amb focus a la finestra (±2 %; `Shift` ±10 %). `role="slider" aria-label="Posició horitzontal de l'enquadrament vertical" aria-valuenow={pct}`.
   - Estat sense vídeo carregat: `Skeleton` fosc (`bg-slate-800 animate-pulse`) + `Loader2`.
2. **Transport** `flex items-center gap-8 mt-8`: Play/Pausa `w-[36px] h-[36px] rounded-full bg-brand text-white` (`aria-label`), temps `text-[12px] tabular-nums` "0:12 / 0:52 del clip", i `ToolButton` "Escolta el tall" (`Repeat`, `active` quan el bucle és actiu: reprodueix de l'entrada a la sortida i para).
3. **Línia de temps del modal** (`ClipRangePicker`), `mt-12`:
   - Finestra visible: del **torn anterior** a l'inici fins al **torn posterior** al final, mínim [inici − 60 s, final + 60 s].
   - Regle `h-[18px] text-[10px] text-text-tertiary tabular-nums` (temps del ple).
   - Pista única `h-[44px] rounded-small bg-slate-100 overflow-hidden relative`: blocs de parlant amb `colorDeGrup` al 35 % d'opacitat fora del tall i al 100 % dins; noms `text-[10px] font-semibold`. Si hi ha forma d'ona disponible, a sobre (P2: depèn de tenir l'àudio).
   - Tall: zona `ring-2 ring-amber-400 ring-inset` amb mànecs ambre (com §7.4, impacte 24 px; a mòbil 44 px); fora del tall `bg-white/60` per sobre (atenuat).
   - Línies del torn original (inici/final de la intervenció) `border-l border-dashed border-brand/60` amb l'etiqueta "Intervenció".
   - Capçal `w-[2px] bg-text-primary` amb cap.
   - Imantació a límits de segment i de torn (+ `vibrate(8)`).
   - Sota la pista, **"Comença:" / "Acaba:"** amb les paraules de la transcripció que cauen just al tall: `text-[12px] text-text-secondary`, les paraules dins el tall en `text-text-primary font-medium`, `«…»`. Si el tall cau enmig d'un segment: icona `AlertTriangle` 12 px ambre + "Talla enmig d'una frase" i enllaç "Ajusta".
   - Botons d'ajust ràpid: `[−10 s] [+10 s]` a cada extrem (`ToolButton` compactes `h-[28px]`) i "Només la intervenció" (tall exacte al torn ±0,5 s) i "Restableix (±10 s)".
   - Per defecte: **10 s abans de l'inici** de la intervenció fins a **10 s després del final** (retallat a [0, durada del ple]).

**Columna dreta (260 px)** `space-y-16`:
- **Format**: etiqueta de secció + `SegmentedControl` vertical a tota l'amplada (dues opcions `h-[40px]`, cadascuna amb icona 16 px, nom en `text-[13px] font-semibold` i `text-[11px] text-text-tertiary` "Reels, TikTok, Shorts" / "YouTube, X, web"). Sota, a 9:16: ajuda `text-[12px] text-text-secondary` "Arrossega el requadre per enquadrar qui parla." + `ToolButton` "Centra".
- **Subtítols**: fila amb etiqueta i `role="switch"` (estil clar: `w-[36px] h-[20px] rounded-full bg-slate-300` → `bg-brand`), actiu per defecte; si actiu, `Select` d'estil (Karaoke / Caixa / Contorn / Editorial / Mínim) amb el per defecte del format.
- **Rètol amb el nom** (P1): interruptor, actiu per defecte si el regidor està identificat ("Marta Puig · Regidora d'Hisenda").
- **Durada**: `text-[20px] font-semibold tabular-nums` "1:12" + estat `text-[12px]` (✓ "Bona durada per a xarxes" `text-emerald-700` / ⚠ "Llarg per a xarxes" `text-amber-700` si > 90 s / "Massa curt" si < 3 s, i en aquest cas Exporta queda desactivat).

**Peu** `sticky bottom-0 flex items-center gap-8 px-20 py-12 border-t border-border bg-background/60`:
- Esquerra: `text-[12px] text-text-tertiary` (només mentre exporta) "Pots tancar: t'avisarem quan estigui llest."
- Dreta: `ActionButton variant="secondary"` **"Obre a l'editor"** (`SquarePen`) i `ActionButton variant="primary"` **"Exporta"** (`Download`). Primària a la dreta.

### 15.3 Estat "exportant" dins el modal

En prémer **Exporta**, el contingut no desapareix: la columna dreta es substitueix per un **panell de progrés** i l'escenari queda congelat (`opacity-60`, sense interacció):

```
EXPORTANT
◔ Descarregant el tros del vídeo        34 %
████████░░░░░░░░░░░░░░░░
① A la cua  ✓   ② Preparant ●   ③ Renderitzant ○   ④ Llest ○
Iniciat fa 12 s · queda ~1 min
[Cancel·la]
```

- `BarraProgres` + percentatge + fase en paraules + temps relatiu + `Stepper` de 4 passos (`components/parlament/ui/overlays.tsx`). `aria-live="polite"` a la fase.
- Peu: "Obre a l'editor" es desactiva; el primari passa a **"Tanca"** (secundari) amb el text esquerre "Pots tancar: t'avisarem quan estigui llest."
- **En acabar**: el panell es torna verd (`bg-emerald-50 border-emerald-200 rounded-card p-12`) "Llest! La descàrrega comença automàticament." + botó **"Descarrega"** (per si el navegador bloqueja la descàrrega automàtica) + enllaç "Veure a Altaveu". La descàrrega automàtica es dispara una sola vegada.
- Si l'usuari ha tancat el modal: toast global "Clip llest: Marta Puig (9:16)" amb acció **Descarrega** (durada 10 s) i el clip queda a la Biblioteca.
- **Error**: panell `bg-red-50 border-red-200 text-red-800` amb el missatge i "Torna-ho a provar" / "Obre a l'editor".

### 15.4 Mòbil (pantalla completa)

```
┌────────────────────────────────┐
│ ✕   Clip per a xarxes           │ 52
│ (●) Marta Puig · PSC            │
├────────────────────────────────┤
│▓▓▓▓▓▓▓┌──────┐▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│  escenari 16:9 a tota l'amplada
│▓▓▓▓▓▓▓│ (⇔)  │▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│  (arrossega a qualsevol lloc)
│▓▓▓▓▓▓▓└──────┘▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│
│ ▶  0:12 / 0:52   [⟳]  [Resultat]│ 48
├────────────────────────────────┤
│ 1:23:30 ┊         ┊ 1:24:43    │
│ ░░[▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓]░░░░░ │ 56 (mànecs 44 px d'impacte)
│ Comença: «…Aquest pressupost…» │
│ Acaba: «…moltes gràcies.»      │
│ [−10 s][+10 s]    [−10 s][+10 s]│ 44
├────────────────────────────────┤
│ [ 📱 Mòbil 9:16 | 🖥 Escriptori ]│ 48 segmentat a tota l'amplada
│ Subtítols                 [●  ] │ 52
│ Estil: Karaoke              ›   │ 52
│ Durada 1:12 · Bona durada       │
├────────────────────────────────┤
│ [Obre a l'editor] [⤓ Exporta ] │ 64 + safe-area, enganxat
└────────────────────────────────┘
```

- Contenidor `fixed inset-0 z-[200] bg-surface flex flex-col h-[100dvh]`; entrada des de baix (`translate-y` 220 ms, `motion-reduce:` sense). Botó Enrere del navegador / gest de tornar = tancar (afegir una entrada d'historial en obrir).
- Contingut amb scroll `flex-1 overflow-y-auto overscroll-contain`; l'escenari i el transport queden **enganxats a dalt** (`sticky top-0 z-10 bg-surface`) perquè el vídeo es vegi mentre s'ajusta el tall.
- Escenari: com a escriptori, però **tota la superfície** és zona d'arrossegament del retall (`touch-none`), i un toc curt = play/pausa. A 360 px, el retall 9:16 fa ~64 × 113 px: per això hi ha el botó **"Resultat"** (`h-[32px] px-10 rounded-pill bg-slate-100 text-[12px] font-semibold`) que commuta a la **vista retallada**: el contenidor passa a `aspect-[9/16] h-[46dvh] mx-auto overflow-hidden` i l'iframe s'escala a l'alçada del contenidor i es desplaça amb `translateX(-cropX)` (és CSS sobre l'element iframe, funciona). En aquesta vista, arrossegar mou el vídeo per sota del marc (com retallar una foto a Instagram). Commutar no perd la posició.
- Línia de temps: mànecs de 16 px visibles i 44 px d'impacte; el globus de temps apareix **sobre el dit** desplaçat 48 px amunt per no quedar tapat.
- Totes les files de control `min-h-[48px]`; segmentat `h-[44px]` a tota l'amplada; interruptor `w-[44px] h-[26px]`.
- Peu `sticky bottom-0 grid grid-cols-2 gap-8 px-16 pt-10 pb-[max(10px,env(safe-area-inset-bottom))] border-t border-border bg-surface`, botons `h-[48px] text-[15px]`.
- Estat exportant: el peu es converteix en barra de progrés enganxada (fase + % + `BarraProgres height={6}`) i botó "Tanca"; en acabar, "Descarrega" (o "Comparteix" amb `navigator.share` si es pot) a tota l'amplada.

### 15.5 Errors i casos límit del modal

| Cas | Disseny |
|---|---|
| El ple no té vídeo de YouTube | L'ítem del menú no apareix; si s'hi arriba, `EmptyState` "Aquest ple no té vídeo" i només "Crea una cita". |
| Vídeo privat / no incrustable | Escenari amb `VideoOff` i "No es pot previsualitzar el vídeo aquí." La línia de temps funciona igual (transcripció); Exporta continua disponible. |
| Intervenció molt llarga (> 5 min) | Tall per defecte = primers 60 s + avís ambre "La intervenció dura 7 min: hem proposat el primer minut. Ajusta el tall o obre l'editor." |
| Sense permís EDIT d'Altaveu | Cap opció d'Altaveu al menú. |
| Error en crear el clip | Toast d'error + el modal es manté obert amb els canvis. |

---

## 16. Cites, Biblioteca i Marca

### 16.1 Cites (`/altaveu/cites`)

Targeta-imatge (PNG) amb una frase d'una intervenció. Llistat clar en graella; editor fosc com el de vídeo però simplificat.

**Llistat**: graella `grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-12`; targeta `rounded-card border border-border bg-surface shadow-card overflow-hidden hover:shadow-card-hover`, imatge a dalt amb la seva proporció real (`aspect-square`/`aspect-[4/5]`/`aspect-[9/16]` amb `object-cover`), a sota `px-10 py-8`: nom `text-[12px] font-semibold truncate`, "Ple de març · fa 2 dies" `text-[11px] text-text-tertiary`, i `···` (Descarrega · Duplica · Edita · Elimina). Buit: "Encara no hi ha cites. Des d'un ple, selecciona una frase i tria «Crea una cita»."

**Editor de cita** (`/altaveu/cites/[id]`, estudi fosc): escriptori = visor central + inspector 348 px (sense línia de temps); mòbil = visor a dalt + full amb pestanyes (Text · Estil · Format).
- Camps: **Frase** (textarea, comptador; ambre > 180 caràcters, amb "Escurça-la: les cites curtes funcionen millor"), **Autor** (nom, càrrec, grup pre-omplerts), **Data i context** ("Ple ordinari, 12 de març de 2026"), **Foto** (foto del regidor / sense / pujar), **Logo**, **Format** (1:1, 4:5, 9:16, 16:9).
- Plantilles:

| Nom | Especificació (relativa a l'amplada W) |
|---|---|
| **Cita clàssica** | Fons blanc; cometes « de 18 % W, color del grup, a dalt a l'esquerra; frase Inter 700 6 % W, #0D1B2A, interlineat 1,25; peu: filet de 12 % W × 0,6 % W en color del grup + nom Inter 700 3,4 % W + càrrec · grup Inter 500 2,6 % W #6B7A8D; logo a baix a la dreta 10 % W. |
| **Foto i frase** | Foto del regidor a mida completa amb degradat inferior negre (0→85 %, només a la meitat inferior, és funcional per llegibilitat); frase Inter 800 6,5 % W blanca a baix; nom en pastilla del color del grup. |
| **Titular** | Fons del color del grup (o del color principal de la marca); frase Inter 900 majúscules 7,5 % W, text contrastat; nom i data a baix en Inter 600 3 % W al 85 %. |

- Accions: **Descarrega PNG** (primari), Copia la imatge (Clipboard API), Copia el text de la publicació.

### 16.2 Biblioteca (`/altaveu/biblioteca`)

Vídeos exportats, a punt per publicar.

- Filtres: cerca, Format, Regidor/grup, Ple, Data.
- Escriptori: graella `grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-12`. Targeta: miniatura amb la **proporció real** del format (un 9:16 es veu vertical, `max-h-[320px]`); en passar-hi el ratolí, reproducció silenciosa en bucle de la previsualització (`<video muted playsInline preload="none">`, només si `prefers-reduced-motion: no-preference`); a sota: títol 2 línies, xips de format, durada, "fa 2 dies", i accions **Descarrega** (si hi ha diverses variants, `MenuAccions` per variant) i `···` (Obre a l'editor · Copia el text de la publicació · Copia l'enllaç · Elimina).
- Mòbil: 2 columnes `gap-8`; tocar obre un **visor a pantalla completa** (fons negre) amb el vídeo i botons grans "Descarrega" / "Comparteix".
- "Text de la publicació" (P1): text suggerit (frase + "— Nom, Grup" + hashtags del municipi configurats a Marca), copiable.
- Buit: "Encara no has exportat cap clip." + "Ves a la cua".

### 16.3 Marca (`/altaveu/marca`, només EDIT)

Llista de **kits de marca**: un del municipi (o de l'equip) i un per a cada grup municipal (creat automàticament amb el nom i el color del grup).

```
┌ KITS DE MARCA ───────────────────────────────────────────────┐
│ ┌──────┐ El nostre equip         Per defecte    [Edita]      │
│ │ LOGO │ ■ ■ ■  Inter · Karaoke · Barra de grup              │
│ └──────┘                                                     │
│ ┌──────┐ PSC                      (color del grup)  [Edita]  │
│ │  —   │ ■  sense logo · usa la tipografia per defecte       │
│ └──────┘                                                     │
└──────────────────────────────────────────────────────────────┘
```

Formulari d'un kit (`max-w-[720px]`, seccions en targeta `rounded-card border bg-surface p-16`):
- **Logo**: pujada (SVG o PNG transparent; zona `border-2 border-dashed border-border rounded-card h-[120px]`) amb previsualització sobre fons clar i fosc alhora; variant per a fons fosc opcional.
- **Colors**: principal, secundari, ressaltat (subtítols karaoke); entrades hex + mostra `w-[32px] h-[32px] rounded-small`; avís de contrast si el text blanc sobre el principal no arriba a 4,5:1.
- **Tipografia**: selector d'una llista tancada de fonts disponibles al servidor de render (Inter, Geist, Montserrat, Source Serif, Roboto Slab), amb mostra.
- **Plantilles per defecte**: subtítols (per format vertical i horitzontal), rètol, títol.
- **Intro / outro**: targeta generada (logo + color, 1,5 s) o vídeo pujat (MP4, ≤ 5 s).
- **Hashtags i text de la publicació** (P1).
- Previsualització en directe a la dreta (escriptori, `sticky top-16`): un fotograma 9:16 amb subtítols, rètol i logo aplicats.

---

## 17. Interaccions, gestos, hàptica i dreceres

### 17.1 Gestos tàctils

| Context | Gest | Acció |
|---|---|---|
| Transcripció del ple | Mantenir premut 500 ms | Menú contextual (full inferior), vibració 15 ms |
| Visor de l'editor | Toc | Play/pausa |
| Visor de l'editor | Doble toc esquerra/dreta | −2 s / +2 s |
| Visor (eina Enquadra) / escenari del modal | Arrossegar 1 dit | Moure l'enquadrament (imantació al centre, vibració 8 ms) |
| Visor (eina Enquadra) | Pinça | Escala de l'enquadrament |
| Visor (capa seleccionada) | Arrossegar | Moure la capa (subtítols, rètol, títol, logo) |
| Línia de temps (mòbil) | Arrossegar | Desplaçar el material sota el capçal fix (inèrcia) |
| Línia de temps | Pinça | Zoom |
| Mànec de retall | Arrossegar | Ajustar el tall; vibració 8 ms en imantar, 15 ms en creuar el tall original |
| Paraula de la transcripció (editor) | Toc / mantenir premut | Saltar / començar selecció |
| Full inferior | Arrossegar la nansa | Canviar d'ancoratge / tancar |

`navigator.vibrate` sempre dins `try {}` i només si l'usuari no té `prefers-reduced-motion: reduce` (com a proxy de "menys estímuls"). Mai vibracions de més de 20 ms.

Tots els elements arrossegables usen Pointer Events (`onPointerDown` + `setPointerCapture`) i `touch-action: none` només a la zona d'arrossegament (no a tota la pantalla, per no trencar el scroll).

### 17.2 Dreceres de teclat (editor, escriptori)

Desactivades quan el focus és en un `input`, `textarea` o `contentEditable`. Diàleg d'ajuda amb `?` (`Modal` clar de 560 px, dues columnes, `kbd` `inline-flex h-[22px] min-w-[22px] px-6 rounded-[5px] border border-border bg-background text-[11px] font-semibold`).

| Tecla | Acció |
|---|---|
| `Espai` | Reprodueix / pausa |
| `J` / `K` / `L` | Enrere (cada pulsació: −5 s, −10 s…; reproducció inversa no és fiable en HTML5) / Pausa / Endavant (1×, 2×, 4× en prémer repetidament) |
| `K` + `J` / `K` + `L` | Un fotograma enrere / endavant |
| `←` / `→` | ±1 fotograma (1/25 s) |
| `Shift` + `←` / `→` | ±1 s |
| `↑` / `↓` | Punt d'edició anterior / següent (límits de frase, torn, tall) |
| `Alt` + `←` / `→` | Paraula anterior / següent |
| `I` / `O` | Entrada / sortida al capçal |
| `Shift` + `I` / `O` | Ves a l'entrada / sortida |
| `Alt` + `X` | Torna al tall original |
| `S` | Divideix al capçal |
| `Supr` / `Retrocés` | Elimina la selecció (tall intern) o la capa seleccionada |
| `Ctrl/⌘` + `Z` | Desfés |
| `Ctrl/⌘` + `Shift` + `Z`, `Ctrl` + `Y` | Refés |
| `+` / `−` | Zoom de la línia de temps |
| `Shift` + `Z` | Ajusta la línia de temps al tall |
| `N` | Imantació sí/no (`Alt` mantingut: desactiva temporalment) |
| `G` | Guies de zona segura |
| `V` | Vista font / resultat (enquadrament) |
| `Shift` + `K` | Afegeix punt clau d'enquadrament |
| `1`…`7` | Eines de l'inspector |
| `Ctrl/⌘` + `F` | Cerca a la transcripció |
| `Ctrl/⌘` + `E` | Exporta |
| `Ctrl/⌘` + `[` / `]` | Plega la transcripció / l'inspector |
| `Esc` | Deselecciona → tanca popover → (si no hi ha res) torna a la cua (amb confirmació si hi ha un desament pendent) |
| `?` | Ajuda de dreceres |

Modal ràpid: `Espai` reprodueix, `I`/`O` posen entrada/sortida, `←`/`→` mouen el retall si té focus, `Ctrl/⌘+Intro` Exporta, `Esc` tanca.

### 17.3 Desfer / refer

- Historial per clip (en memòria, 100 passos). Les accions contínues (arrossegar un mànec, un lliscador) s'agrupen en **un sol pas** en deixar anar.
- Botons amb `title` descriptiu ("Desfés: Elimina 6 silencis"). En desfer, un micro-avís a la barra superior `text-[11px] text-slate-400` "S'ha desfet: Elimina 6 silencis" durant 2 s (`aria-live="polite"`).
- Desament automàtic 800 ms després de l'últim canvi (indicador "Desant… / Desat").

### 17.4 Edició simultània (equips de 2–5 persones)

Si una altra persona té obert el mateix clip, banner sota la barra superior `h-[32px] bg-amber-500/10 text-amber-200 text-[12px] px-12 flex items-center gap-6` amb `Users` "L'Anna també està editant aquest clip. Els canvis de l'últim que desi prevaldran." (P1; el detall de bloqueig el decideix l'anàlisi funcional).

---

## 18. Estats globals

### 18.1 Editor

| Estat | Disseny |
|---|---|
| **Carregant l'editor** | Carcassa fosca completa amb skeletons: barra superior (rectangles `bg-slate-800 rounded-[6px]` de 160 × 14 i 80 × 32), visor `bg-slate-900` amb el marc buit del format, inspector amb 5 barres `h-[12px]`, línia de temps amb 4 pistes `bg-slate-800/60 animate-pulse motion-reduce:animate-none`. |
| **Clip encara PENDENT/PREPARANT** | L'editor s'obre igualment (no bloqueja): el visor mostra **l'iframe de YouTube** (com al modal, amb màscara) i un banner superior `bg-sky-500/10 border-b border-sky-400/30 text-sky-100 text-[12px] h-[36px]` "Preparant el vídeo per editar · Descarregant el tros del vídeo · 45 %" + `BarraProgres` mini. Es poden ajustar el tall (amb la transcripció i els blocs de parlant), triar format, enquadrament aproximat, subtítols i rètol. Les pistes de vídeo i d'àudio mostren `Skeleton` ratllat amb "Preparant…". Quan arriba a LLEST, es canvia al `<video>` local sense perdre la posició (fos de 200 ms) i un toast intern "Vídeo a punt: ja pots fer l'enquadrament precís". Exporta es manté disponible (el servidor ja esperarà). |
| **ERROR de preparació** | Visor amb `AlertTriangle` 24 px `text-red-300`, "No s'ha pogut preparar el vídeo" + missatge, botons "Torna-ho a provar" (primari) i "Torna a la cua". La resta d'eines continua operativa (amb previsualització YouTube). |
| **Clip no trobat / sense permís** | Pantalla clara normal (no l'estudi) amb `EmptyState` "Aquest clip no existeix o no hi tens accés" + "Torna a Altaveu". |
| **Sense connexió** | Indicador de desat en ambre (§5.2); les accions de servidor (Exporta, Recupera 30 s) es desactiven amb `title` "Sense connexió". |
| **Recuperant material** | Progrés en línia a la línia de temps (§7.1). |
| **Renderitzant** | Botó Exporta convertit en indicador de progrés (§5.2) + panell Exporta (§13.1). |
| **Exportat** | Badge "Exportat" al costat del títol; si hi ha canvis posteriors, "Canvis sense exportar". |

### 18.2 Toasts globals

Fets amb `useToast` (clar, per sobre de tot):
- "Afegit a la cua d'Altaveu" · acció **Obre**.
- "Clip exportat: «…»" · acció **Descarrega**.
- "No s'ha pogut exportar «…»" (error) · acció **Veure**.

---

## 19. Accessibilitat

- **Contrast**: totes les combinacions de text del mode estudi de §1.2 compleixen AA (text-slate-400 com a mínim per a text). El text sobre colors de grup usa `textSobreColor`.
- **Focus visible** a tots els controls (anell sky al fosc, `ring-brand/40` al clar). Ordre de tabulació de l'editor: barra superior → visor (capes) → transport → inspector (rail → panell) → línia de temps (capçal → mànec d'entrada → mànec de sortida → blocs) → transcripció.
- **Rols**: capçal i mànecs `role="slider"` amb `aria-valuetext` llegible ("1 minut 23 segons"); finestra d'enquadrament `role="slider"`; rail `role="tablist"` vertical; plantilles `role="radiogroup"`; interruptors `role="switch"`; barres de progrés `role="progressbar"` amb `aria-valuenow` i `aria-valuetext` ("45 %, descarregant el tros del vídeo"); fulls inferiors `role="dialog" aria-modal="false"` amb `aria-label` (no modals: el visor continua accessible); menú contextual `role="menu"` + `menuitem`.
- **Regions vives** (`aria-live="polite"`): estat de desat, fase d'exportació/preparació, accions desfetes, resultat d'"Elimina silencis", canvis d'estat a la cua.
- Botons d'icona sempre amb `aria-label` + `title` (`IconButton` ja ho fa).
- **Moviment**: totes les animacions amb `motion-reduce:` (transicions, `animate-pulse`, scroll suau, reproducció automàtica a la Biblioteca); vibració desactivada amb `prefers-reduced-motion`.
- **Objectius tàctils**: ≥ 44 px a l'editor mòbil i al modal mòbil; ≥ 32 px a la resta.
- **Alternatives als gestos**: tot el que es fa arrossegant té botons (±10 s, "Entrada aquí", lliscadors, "Centra") i teclat.
- **Subtítols** com a funció d'accessibilitat del contingut publicat: activats per defecte i amb avís si s'exporta sense ("Recomanem subtítols: molta gent mira els vídeos sense so").
- Idioma: `lang="ca"` als textos generats; els subtítols mantenen la llengua de la transcripció.

---

## 20. Microcopy

### 20.1 Glossari (usar sempre el mateix terme)

| Concepte | Terme a la UI | Evitar |
|---|---|---|
| Fragment de vídeo | **clip** | tall (com a nom), vídeo curt |
| Inici/final del fragment | **entrada / sortida** | in/out, punt d'inici |
| Ajust dels límits | **tall** ("ajusta el tall") | trim |
| Fer més llarg | **amplia el tall**, **recupera N s anteriors/posteriors** | estendre |
| Proporció | **format** (Vertical 9:16, Retrat 4:5, Quadrat 1:1, Horitzontal 16:9) | aspect ratio |
| Moure el retall | **enquadrament / enquadra** | reframe, crop |
| Text sobreimprès d'una persona | **rètol** | lower third, faldó |
| Text superior | **títol** (ganxo a l'ajuda) | hook |
| Fitxer final | **exporta / exportació** | renderitza (només com a fase tècnica: "Renderitzant") |
| Clip a punt | **Llest per editar** | Ready |

### 20.2 Textos clau

- Pestanya: "Altaveu". Subpestanyes: "Cua", "Biblioteca", "Cites", "Marca".
- Menú: "Genera clip per a xarxes…", "Envia a la cua d'Altaveu", "Crea una cita…", "Reprodueix des d'aquí", "Copia el text", "Copia com a cita", "Copia l'enllaç a aquest moment", "Copia l'enllaç de YouTube a aquest moment", "Selecciona aquest torn", "Cancel·la".
- Modal: títol "Clip per a xarxes"; "Mòbil · 9:16", "Escriptori · 16:9"; "Arrossega el requadre per enquadrar qui parla."; "Centra"; "Escolta el tall"; "Comença:" / "Acaba:"; "Talla enmig d'una frase"; "Ajusta"; "Només la intervenció"; "Restableix (±10 s)"; "Subtítols"; "Estil"; "Durada"; "Bona durada per a xarxes"; "Llarg per a xarxes: prova de deixar-lo per sota de 90 s"; "Massa curt"; "Obre a l'editor"; "Exporta"; "Pots tancar: t'avisarem quan estigui llest."; "Llest! La descàrrega comença automàticament."; "Descarrega"; "Veure a Altaveu".
- Fases: "A la cua · posició 2", "Descarregant el tros del vídeo", "Extraient l'àudio", "Alineant les paraules", "Generant miniatures i forma d'ona", "Preparant capes", "Renderitzant 9:16", "Desant el fitxer", "Iniciat fa 12 s", "Queda ~1 min".
- Editor: "Torna a la cua", "Sense títol", "Desat", "Desant…", "Sense connexió: es desarà en tornar", "Desfés: …", "Refés: …", "Tall original", "Recupera 30 s anteriors", "Recupera 30 s posteriors", "Arriba al límit del que s'ha descarregat.", "Torna al tall original", "Ajusta a frases completes", "Divideix al capçal", "Elimina la selecció", "Recupera el fragment eliminat", "Elimina silencis", "Els canvis només afecten aquest clip.", "Defineix el tall", "Elimina del clip", "Vista font", "Vista resultat", "Encaixa sencer", "Afegeix punt clau", "Punt clau afegit a 0:12,4", "Variants a exportar", "Exporta 2 vídeos", "Canvis sense exportar".
- Errors: "No s'ha pogut carregar la cua.", "No s'ha pogut preparar el vídeo.", "No s'ha pogut descarregar el vídeo de YouTube.", "No s'ha pogut renderitzar el 9:16.", "Torna-ho a provar", "Copia el detall".
- Buits: "Encara no hi ha cap clip", "Cap clip amb aquests filtres", "Encara no has exportat cap clip.", "Encara no hi ha cites."
- Confirmacions: "Eliminar el clip «…»? Els fitxers exportats també s'esborraran." [Cancel·la] [Elimina]; "Tancar l'editor? Hi ha canvis que encara no s'han desat." [Continua editant] [Tanca igualment].

A JSX, apòstrofs amb `&apos;` ("Torna a l&apos;editor"); punt volat correcte: "Cancel·la", "col·loca".

---

## 21. Components a crear (prioritzats)

Carpeta `components/municipi/altaveu/` (excepte on s'indica).

### P0: flux mínim (menú → modal → exportació → cua)

| Fitxer | Responsabilitat |
|---|---|
| `estats.ts` | `CLIP_ESTAT_META` (etiqueta, classes clares i fosques, icona, barra), formats (`FORMATS` amb nom, proporció, mida de sortida, ús). |
| `estudi.ts` | Constants de classes del mode estudi (§1.2). |
| `ClipEstatBadge.tsx` | Badge d'estat (variant `clar` / `fosc`). |
| `../plens/TornContextMenu.tsx` (o `components/ui/ContextMenu.tsx` genèric) | Menú contextual popover/full inferior (§14). |
| Canvis a `../plens/PleVisor.tsx` (`TornItem`) | `onContextMenu`, `useLongPress`, botó `···`, `select-none` tàctil. |
| `ClipRapidDialog.tsx` | Modal ràpid (escriptori i mòbil) (§15). |
| `EnquadramentMascara.tsx` | Capa sobre l'iframe amb màscara 9:16 arrossegable i vista "Resultat" (§15.2, reutilitzada a l'editor en estat PREPARANT). |
| `ClipRangePicker.tsx` | Línia de temps simple del modal: blocs de parlant, mànecs, imantació, "Comença/Acaba" (§15.2). |
| `FormatSegmentat.tsx` | Selector Mòbil 9:16 / Escriptori 16:9 (i variant de 4 formats). |
| `ExportProgres.tsx` | Progrés d'exportació (barra, %, fase, temps, `Stepper`), clar i fosc. |
| `AltaveuSubTabs.tsx` | Subpestanyes (§2.2). |
| `CuaClips.tsx` | Pàgina de la cua: resum, filtres, llista, estats (§4). |
| `ClipFila.tsx` | Fila/targeta de clip (escriptori i mòbil). |
| `useClipsCua.ts` | Dades + sondeig en temps real (contracte de l'anàlisi funcional). |

### P0: editor bàsic

| Fitxer | Responsabilitat |
|---|---|
| `editor/EditorShell.tsx` | Carcassa fosca de pantalla completa, graella responsiva, bloqueig de scroll, `Esc`. |
| `editor/EditorTopBar.tsx` | Títol, desat, desfer/refer, format, exporta. |
| `editor/Visor.tsx` | `<video>` + enquadrament CSS + capes + guies + selecció de capes. |
| `editor/Transport.tsx` | Controls de reproducció. |
| `editor/Timeline.tsx` | Línia de temps (pistes, zoom, capçal, mànecs, zones recuperables, imantació). |
| `editor/timeline/PistaParlants.tsx`, `PistaAudio.tsx`, `PistaSubtitols.tsx`, `Regle.tsx`, `ManecRetall.tsx`, `Capcal.tsx` | Subcomponents de pista. |
| `editor/TranscripcioSync.tsx` | Transcripció sincronitzada amb selecció → tall (§8). |
| `editor/Inspector.tsx` | Rail + panells. |
| `editor/panells/PanellRetall.tsx`, `PanellFormat.tsx`, `PanellSubtitols.tsx`, `PanellExporta.tsx` | Panells P0. |
| `editor/EinesMobil.tsx` + `editor/EinaFull.tsx` | Barra d'eines inferior i full no modal (§6). |
| `editor/useEditorEstat.ts` | Estat del clip, historial (desfer/refer amb agrupació), desament automàtic. |
| `editor/useDreceres.ts` | Dreceres de teclat (§17.2). |
| `editor/useImantacio.ts` | Càlcul d'objectius d'imantació + vibració. |
| `capes/Subtitols.tsx` + `plantilles.ts` | Renderitzat de subtítols (5 plantilles, mides relatives a H) compartit amb les miniatures de plantilla. |

### P1

| Fitxer | Responsabilitat |
|---|---|
| `editor/panells/PanellRetol.tsx`, `capes/Retol.tsx`, `capes/Titol.tsx` | Rètol i títol (§11). |
| `editor/panells/PanellMarca.tsx`, `capes/Logo.tsx`, `capes/BarraProgresVideo.tsx` | Logo, barra de progrés, intro/outro, fosa. |
| `editor/panells/PanellAudio.tsx` | Volum, normalització, silencis, velocitat (§12). |
| `editor/timeline/PistaGrafics.tsx`, `PistaEnquadrament.tsx` | Pistes de capes i de punts clau. |
| `editor/DreceresDialog.tsx` | Ajuda de dreceres. |
| `Biblioteca.tsx`, `BibliotecaTargeta.tsx` | Biblioteca (§16.2). |
| `marca/MarcaKits.tsx`, `marca/MarcaKitForm.tsx` | Kits de marca (§16.3). |
| `ConsellAltaveu.tsx` | Consell de descobribilitat a la transcripció del ple. |

### P2

| Fitxer | Responsabilitat |
|---|---|
| `cites/CitesLlista.tsx`, `cites/CitaEditor.tsx`, `cites/plantilles.ts` | Cites (§16.1). |
| `editor/PresenciaBanner.tsx` | Avís d'edició simultània. |
| Comptador a `MunicipiTabs` | Clips en curs. |
| Suggeriment de títol amb IA, "Segueix el parlant", música | Extres. |

---

## 22. Dependències de dades que el disseny necessita

Per a l'anàlisi funcional / backend; sense aquests punts, algunes peces del disseny s'han de degradar com s'indica.

1. **Temps per paraula**. `PleSegment` (`lib/municipi-plens.ts`) només té `start/end` per segment. El karaoke, el "clic a una paraula" i la imantació a paraules necessiten temps per paraula. Proposta: alinear-les durant la fase PREPARANT (alineació forçada sobre l'àudio del tros). **Degradació**: interpolar proporcionalment dins el segment (aproximat) i imantar només a segments.
2. **Forma d'ona** (pics, ~100 per segon) i **tira de fotogrames** (sprite, 1 cada 1–2 s) generats a PREPARANT.
3. **Marges recuperables**: el servidor descarrega per defecte ±30 s al voltant del tall original, i ofereix una acció "amplia N s" amb progrés propi.
4. **`YoutubePlayer`** necessita ampliar el seu `YoutubePlayerHandle` amb `play()`, `pause()` i una prop `controls={false}` (paràmetre `controls=0`), a més d'aturar-se a la sortida per al bucle "Escolta el tall" (fet al client comparant `onTime`).
5. **Progrés per fase** a cada clip: `estat`, `fase` (text), `progres` (0–100), `iniciatAt`, `estimacioSegons?`, `posicioCua?`, `error?` — mateix contracte que els plens per poder reutilitzar `BarraProgres` i el patró de `PlensApp`.
6. **Variants de format** per clip, cadascuna amb enquadrament (`x`, `y`, `escala`, punts clau) i posició de capes; i **exportacions** per variant (URL, mida, data).
7. **Permís `altaveu`** (VIEW/EDIT) a `lib/municipi-permissions`.
8. **Fonts** de les plantilles disponibles tant al client com al servidor de render (ffmpeg/libass), perquè la previsualització coincideixi.
9. **Notificació de final de render** (sondeig o SSE) que permeti el toast global amb "Descarrega" fins i tot fora d'Altaveu.
