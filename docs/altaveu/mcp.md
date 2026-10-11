# Altaveu · eines MCP

> Perquè un client MCP (Claude Desktop/Code, claude.ai) pugui **editar completament projectes de vídeo** d'Altaveu i **proposar vídeos** que una persona revisa.
> Codi: `lib/mcp-tools-altaveu.ts` (registre de les eines), `lib/altaveu/mcp/operacions.ts` (operacions → reducers, pur),
> `lib/altaveu/mcp/propostes.ts` (propostes i candidats, pur), `lib/altaveu/mcp/servidor.ts` (accés, BD, desat). Tests: `__tests__/altaveu-mcp.test.ts`.

## 1. Permisos i seguretat

- Les eines actuen **en nom de l'usuari propietari de la clau** (`clio_mcp_…` o OAuth). El context d'accés es recalcula a cada crida amb les mateixes regles que les rutes `/api/altaveu/**` (`lib/altaveu/acces.ts`): global `altaveu` o municipal `altaveu` de l'espai. **VIEW** per llegir; **EDIT** per editar, crear, afegir mitjans, exportar i proposar. Els comptes `mcpOnly` i `municipiOnly` segueixen exactament les mateixes regles (els `municipiOnly` només tenen els permisos dels seus espais).
- **Antifiltració**: sense accés, tot respon «no trobat» (mai es revela l'existència). Una edició només pot fer servir mitjans visibles per l'usuari (o que ja són al projecte) i del **mateix municipi** que el projecte: els d'un altre municipi no entren mai al context de les operacions, i `validaEdicio` torna a comprovar la no-barreja abans de desar. Llegir un ple (transcripció, cerca, candidats) demana a més el permís `plens` (VIEW) de l'espai.
- **Concurrència optimista**: cada escriptura porta la `revisio` llegida; si algú ha desat abans, error `CONFLICT` (torna a llegir i reaplica).
- **Aprovació (G2)**: `exportar_projecte_altaveu` fa servir el mateix punt d'extensió que l'app (`comprovaAprovacioExport`): si el municipi exigeix aprovació i el projecte no és `APROVAT` a la revisió actual, **no exporta** (`APROVACIO_REQUERIDA`). Editar un projecte aprovat el torna a esborrany.
- **Auditoria**: `MCP_TOOL_CALL` a cada crida (només ids i comptadors) i, per a les escriptures, `ALTAVEU_MCP_EDICIO`, `ALTAVEU_MCP_PROJECTE_CREATE`, `ALTAVEU_MCP_RECURS_CREATE`, `ALTAVEU_MCP_EXPORT` i `ALTAVEU_MCP_PROPOSTA` amb l'espai (surten a l'auditoria del municipi). La revisió humana: `ALTAVEU_PROPOSTA_ACCEPT` / `ALTAVEU_PROPOSTA_DISCARD`.
- Límits: 60 crides/minut per clau i 30 escriptures/minut; màxim 200 operacions per crida i 5 propostes per crida.

## 2. Eines

| Eina | Tipus | Què fa |
|---|---|---|
| `llistar_projectes_altaveu` | lectura | Projectes visibles (filtres: `slug`, `ambit`, `estat`, `propostes`, `q`). |
| `obtenir_projecte_altaveu` | lectura | `revisio`, permisos, mitjans, regidors, avisos de manipulació i **resum llegible** de l'edició (`sequenciaId`); `paraules: true` → paraules numerades dels clips principals; `json: true` → edició completa. |
| `llistar_recursos_altaveu` | lectura | Mitjans d'un projecte o de la biblioteca visible, amb estat i interval descarregat. |
| `cataleg_altaveu` | lectura | Efectes (amb paràmetres), transicions (i `bib:<id>`), animacions, capes gràfiques, plantilles i marques, formats, presets, subtítols, àudio i la **guia de les operacions** (`seccions: ["operacions"]`). |
| `transcripcio_altaveu` | lectura | Transcripció d'un mitjà (`recursId`) o d'un rang d'un ple (`slug`, `pleId`, `inici`, `fi`; màx. 1 h). |
| `cercar_paraula_altaveu` | lectura | Cerca literal de paraules dites a les transcripcions (A6). |
| `cercar_moments_plens_altaveu` | lectura | Cerca semàntica i literal a les transcripcions i anàlisis dels plens d'un municipi. |
| `suggerir_clips_ple` | lectura | Candidats de clips d'un ple a partir de l'anàlisi IA (moments clau, confrontacions, votacions, preguntes, contradiccions, compromisos) ajustats a frases senceres. No crea res. |
| `estat_exportacions_altaveu` | lectura | Estat i **enllaç de descàrrega** de les exportacions. |
| `llistar_propostes_altaveu` | lectura | Propostes de vídeo (pendents per defecte). |
| `editar_projecte_altaveu` | escriptura | Aplica **operacions tipades** en ordre (atòmic), desa i respon amb ids creats, avisos, avisos de manipulació (A8) i el resum nou. `simula: true` no desa. |
| `aplicar_edicio_altaveu` | escriptura | Desa una edició JSON completa (`Edicio` v3) validada (`parseEdicio` + `validaEdicio`). |
| `crear_projecte_altaveu` | escriptura | Projecte buit, de plantilla, de mitjans o de trams d'un ple (+ `operacions`). |
| `afegir_recurs_altaveu` | escriptura | Mitjà d'un ple municipal, del Parlament, del Drive, de YouTube o un so lliure. |
| `exportar_projecte_altaveu` | escriptura | Encua el render (respecta G2 i les propostes pendents). |
| `proposar_video_altaveu` | escriptura | Crea **propostes** de vídeo (projectes ja muntats pendents de revisió humana). |

### Temps

- `t`, `inici`, `durada`: segons de la **línia de temps** del vídeo.
- `entrada`, `sortida`, `trams` i cites: segons del **recurs**, que per als plens és el **temps del ple** (el que retornen `transcripcio_altaveu`, `cercar_*` i `suggerir_clips_ple`).
- `fotograma_clau.t`: relatiu a l'inici del clip.

## 3. Operacions d'edició

Cada operació és `{ "op": "<tipus>", ...camps }`. La llista exacta de camps (i quins són opcionals) la dona `cataleg_altaveu` amb `seccions: ["operacions"]`. Totes es tradueixen als reducers purs de `lib/altaveu/accions/**` (els mateixos que fa servir l'editor).

| Grup | Operacions |
|---|---|
| Clips | `inserir_clip` (`pista`: «principal», «nova» o id; `mode`: insereix · ripple · sobreescriu; subtítols automàtics), `inserir_tram_ple` (crea o reutilitza i amplia el tros del ple), `moure_clip`, `canviar_pista_clip`, `retallar_clip` (amb `ripple`), `dividir_clip`, `eliminar_clips` (amb `ripple`), `duplicar_clips`, `velocitat_clip`, `rampa_velocitat`, `revers_clip`, `congelar_fotograma`, `slip_clip`, `roll_clip`, `reordenar_principal`, `propietats_clip` (nom, transform, ajust, opacitat, àudio, color, Ken Burns, animacions), `enquadrament` (per format), `transform_format`, `disposicio` (pantalla dividida, PiP), `separar_audio`, `enllacar_clips`, `desenllacar_clips` |
| Transicions, efectes, animació | `posar_transicio`, `treure_transicio`, `durada_transicio`, `afegir_efecte`, `canviar_efecte`, `treure_efecte`, `reordenar_efecte`, `fotograma_clau` (amb `interp` o `bezier`), `treure_fotograma_clau` |
| Textos i gràfics | `afegir_text` (ganxo, títol, cita…), `editar_text`, `text_ric` (degradat, contorns, ombres, animació per lletra, camí), `afegir_retol` (amb `regidorId` omple nom, càrrec i color), `afegir_capa` (formes, gràfics de dades, targetes…), `props_capa`, `afegir_adhesiu`, `afegir_color` |
| Subtítols | `subtitols` (plantilla, estil, línies, posició), `regenerar_subtitols`, `editar_linia_subtitol` (registra la correcció A4), `eliminar_linies_subtitol`, `afegir_linia_subtitol`, `importar_subtitols` (SRT/VTT) |
| Edició per text | `eliminar_paraules` (A1: `indexs` o `text` literal), `treure_trams`, `treure_silencis` (A2), `treure_crosses` (A3), `muntar_cites` (A7), `transparencia` (A8) |
| Àudio | `pista_audio`, `ducking`, `ajust_ducking`, `sonoritat` (plataforma o LUFS), `afegir_musica`, `efecte_audio` |
| Color | `color_clip` (corbes, rodes, HSL…), `capa_ajust`, `fusio` |
| Projecte | `formats`, `marca`, `publicacio`, `propietats_edicio`, `afegir_marcador`, `editar_marcador`, `eliminar_marcador`, `afegir_pista`, `eliminar_pista`, `propietats_pista` |
| Seqüències | `activar_sequencia` (les operacions següents hi treballen), `crear_sequencia`, `renomenar_sequencia`, `duplicar_sequencia`, `eliminar_sequencia`, `niar_clips`, `desniar` |

Regles: si una operació fa referència a un clip, pista, transició, seqüència o mitjà que no existeix (o que no es pot fer servir), **no es desa res** i l'error en diu l'índex. Una operació que no canvia res surt com a avís. Després d'aplicar-les, l'edició es valida sencera (esquema, mitjans, interval descarregat i àmbit). Si l'edició surt del tros descarregat d'un mitjà, l'error `CAL_AMPLIAR` ho explica: per als plens, `inserir_tram_ple` amplia el tros automàticament.

## 4. Propostes de vídeos

1. El model llegeix el ple (`suggerir_clips_ple`, `transcripcio_altaveu`, `cercar_moments_plens_altaveu`).
2. `proposar_video_altaveu` crea, per a cada proposta, un projecte amb `origenTipus = "MCP"`, `propostaEstat = "PENDENT"` i `proposta` (justificació, públic, xarxes, durada objectiu, text de publicació, trams), visibilitat **ESPAI** (l'equip del municipi el veu), i l'edició ja muntada: trams del ple en ordre, subtítols, rètols de qui parla, ganxo, títols, text de publicació (`edicio.publicacio`) i les operacions addicionals.
3. A Altaveu (`/altaveu` i `/municipi/{slug}/altaveu`), la llista de projectes mostra la insígnia **«Proposta (MCP)»** (punt + text gris, revisio-ui §2.6; la justificació surt en passar-hi per sobre) i la pestanya **Propostes (MCP)**. El menú de la fila té **Accepta la proposta** (passa a esborrany normal: `propostaEstat = ACCEPTADA`) i **Descarta la proposta** (`DESCARTADA` i s'arxiva). Ruta: `POST /api/altaveu/projectes/[id]/proposta { accio: "accepta" | "descarta", motiu? }` (cal poder editar el projecte).
4. Mentre és **pendent**, la proposta es pot obrir i retocar (també des de l'MCP), però **no es pot exportar** (`PROPOSTA_PENDENT`, també des de l'app). Un cop acceptada segueix el flux normal (G2 inclòs).

Model: `VideoProjecte.propostaEstat` (`PENDENT | ACCEPTADA | DESCARTADA`, null = projecte normal) i `VideoProjecte.proposta` (Json), migració `prisma/migrations/20261112120000_altaveu_mcp` (idempotent). `GET /api/altaveu/projectes?proposta=pendents` filtra les pendents i, sense `estat`, la llista inclou tots els projectes no arxivats (també els que són en revisió).

## 5. Exemples

### Llegir i retallar un projecte

```jsonc
// obtenir_projecte_altaveu
{ "projecteId": "cm1abc", "paraules": true }
// → { "revisio": 7, "edicio": { "pistes": [{ "id": "p_v", "principal": true, "clips": [{ "id": "c_1", "tipus": "video", "inici": 0, "fi": 42.3, "tram": [3612.4, 3654.7], ... }] }], "subtitols": {...} },
//     "paraules": [{ "clipId": "c_1", "text": "0:Bon 1:dia 2:eh 3:doncs ..." }], "avisosManipulacio": [] }

// editar_projecte_altaveu
{
  "projecteId": "cm1abc",
  "revisio": 7,
  "operacions": [
    { "op": "treure_crosses" },
    { "op": "eliminar_paraules", "clipId": "c_1", "text": "com deia abans" },
    { "op": "afegir_text", "text": "Quatre anys sense pisos", "inici": 0, "durada": 3, "funcio": "ganxo" },
    { "op": "subtitols", "plantilla": "ressaltat", "maxLinies": 2 },
    { "op": "posar_transicio", "clipA": "c_1", "tipus": "fos", "durada": 0.4 },
    { "op": "afegir_marcador", "t": 0, "nom": "Ganxo", "tipus": "capitol" },
    { "op": "publicacio", "text": "Al ple d'avui... #habitatge" }
  ]
}
// → { "revisio": 8, "resultats": [{ "i": 2, "op": "afegir_text", "canvi": true, "ids": { "clipId": "x_9" } }, ...],
//     "avisos": [], "avisosManipulacio": [{ "tipus": "frase-tallada", "inici": 12.1, ... }], "edicio": {...} }
```

### Afegir un altre moment del ple i música

```jsonc
// editar_projecte_altaveu: el tros del ple es crea (o es reutilitza) i s'insereix al final de la principal amb subtítols
{ "projecteId": "cm1abc", "revisio": 8, "operacions": [{ "op": "inserir_tram_ple", "pleId": "ple_123", "inici": 5120, "fi": 5148 }] }
```

Els sons i altres mitjans s'afegeixen primer amb l'eina `afegir_recurs_altaveu` (no és una operació):

```jsonc
// afegir_recurs_altaveu → { "recursId": "r_mus" }
{ "origen": { "tipus": "BIBLIOTECA", "clau": "musica-calma" }, "projecteId": "cm1abc" }
// editar_projecte_altaveu
{ "projecteId": "cm1abc", "revisio": 9, "operacions": [{ "op": "afegir_musica", "recursId": "r_mus", "volum": -20 }, { "op": "sonoritat", "plataforma": "instagram" }] }
```

### Proposar vídeos a partir d'un ple

```jsonc
// suggerir_clips_ple
{ "slug": "vilanova", "pleId": "ple_123", "duradaMax": 60 }
// → { "candidats": [{ "tipus": "confrontacio", "titol": "AC vs PSC: habitatge", "inici": 3611, "fi": 3668, "qui": "Joan X (AC)", "cita": "...", ... }] }

// proposar_video_altaveu
{
  "slug": "vilanova",
  "propostes": [{
    "titol": "Rèplica sobre l'habitatge",
    "justificacio": "El moment més tens del ple: el govern no respon sobre els pisos promesos el 2023.",
    "public": "Veïns de 25-45 anys preocupats pel lloguer",
    "xarxes": ["instagram", "tiktok"],
    "format": "9:16",
    "duradaObjectiu": 45,
    "ganxo": "On són els 200 pisos?",
    "trams": [{ "pleId": "ple_123", "inici": 3611, "fi": 3640, "nota": "pregunta" }, { "pleId": "ple_123", "inici": 3702, "fi": 3720, "nota": "resposta evasiva" }],
    "titols": [{ "text": "La resposta del govern", "inici": 29, "durada": 2.5, "funcio": "titol" }],
    "textPublicacio": "Al ple de juny vam preguntar pels 200 pisos promesos. La resposta... 👇 #habitatge"
  }]
}
// → { "propostes": [{ "projecteId": "cm9xyz", "url": "https://.../municipi/vilanova/altaveu/p/cm9xyz", "durada": 47.2, "avisosManipulacio": [] }] }
```

### Exportar

```jsonc
// exportar_projecte_altaveu
{ "projecteId": "cm1abc", "revisio": 9, "sortides": [{ "format": "9:16", "preset": "instagram-reel" }] }
// → error APROVACIO_REQUERIDA si el municipi exigeix aprovació (cal enviar-lo a revisió a l'app)
// estat_exportacions_altaveu
{ "projecteId": "cm1abc" }
// → { "exportacions": [{ "estat": "COMPLETAT", "descarrega": "https://.../api/altaveu/exportacions/e1/fitxer?descarrega=1", ... }] }
```

L'enllaç de descàrrega necessita la sessió de Clio de l'usuari (s'obre al navegador).
