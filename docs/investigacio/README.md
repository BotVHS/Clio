# Mòdul Investigació

Mapes de vinculacions societàries (empreses ↔ càrrecs ↔ persones) a partir de les dades
públiques del BORME que mostra **datoscif.es**. Serveix per trobar quins vincles hi ha entre
empreses i persones: consells compartits, persones que administren moltes societats,
camins entre un càrrec públic i un adjudicatari…

> Les dades són públiques però contenen dades personals. Accés restringit pel permís
> `investigacio` (per defecte **NONE**: només administradors fins que es delegui).
> Les coincidències de noms i els senyals de risc són **indicis per verificar**, no proves.

## Ús

1. **Investigació → Nova investigació**: cerca una empresa o persona a datoscif i tria els
   paràmetres:
   - vigència: actuals, totes o només antigues;
   - tipus de vinculació: consellers i administradors, qualsevol, o només apoderats;
   - profunditat: 1–6 nivells o **il·limitada**;
   - màxim de nodes: fins a 5.000;
   - si es descarreguen fitxes i historials.
2. El **rastreig** corre en segon pla al servidor: continua encara que tanquis la pàgina i
   es reprèn sol si el servidor es reinicia. La barra de progrés mostra els nodes, la cua i
   els errors. Es pot aturar i reprendre.
3. **Graf**: taronja = empresa, blau = persona, vermell = origen. La fletxa va de qui ocupa
   el càrrec a l'empresa, i una línia discontínua indica un càrrec finalitzat.
   - Passar el ratolí per sobre d'un node ressalta els seus veïns.
   - Clic: obre la fitxa del node.
   - Clic dret: menú amb aquestes opcions:
     - expandir 1, 2, 3 o tots els nivells des d'aquest node;
     - marcar (sospitós, contrincant, càrrec públic, adjudicatari, fixat);
     - camí més curt fins a un altre node;
     - «És la mateixa que…» (fusionar a mà);
     - amagar el node o les fulles veïnes;
     - obrir la fitxa a datoscif.
4. **Fitxa del node**:
   - dades de l'empresa: CIF, domicili, capital, objecte social i òrgan d'administració;
   - càrrecs amb l'historial de mandats;
   - actes del BORME;
   - variants del nom, marques i notes;
   - «Fitxa completa», que descarrega l'historial de càrrecs i tots els actes.
5. **Panells**:
   - *Duplicats*: suggeriments de fusió pendents i identitats ja fusionades.
   - *Anàlisi*: senyals de risc, nodes centrals, consellers comuns i camí entre dues entitats.
   - *Llistes*: encreuament amb les llistes de referència.
6. **Llistes de referència** (pàgina principal): importa en CSV càrrecs públics o
   adjudicataris de contractes. Cada investigació s'hi encreua: les persones per nom (sense
   tenir en compte l'ordre de les paraules i acceptant variants) i les empreses per CIF o per
   nom.
7. **Exportació**: PNG, CSV de nodes o de vincles, GEXF (Gephi) i **Obre a Organigrama**, que
   crea un organigrama en vista de xarxa (cercles) amb nodes de tipus *Empresa* i *Persona*.

## Duplicats (una sola persona amb noms diferents)

datoscif crea una fitxa per a cada grafia del BORME. Clio les agrupa en una **identitat**, que
es dibuixa com un sol node: la insígnia «×2» indica quantes fitxes hi ha agrupades. Vegeu
`lib/investigacio/dedup.ts`.

| Cas | Exemple | Decisió |
|---|---|---|
| Mateixes paraules, un altre ordre (≥ 3 paraules) | Codina Satorras Elisabet = Elisabet Codina Satorras | Fusió automàtica |
| Mateixes paraules, 2 paraules | Joan Garcia = Garcia Joan | Automàtica si comparteixen empresa (fins a 2 salts); si no, suggeriment |
| Variant del nom de pila | Elisabet / Elisabeth, Josep / José, Pere / Pedro, Carme / Carmen | Automàtica si comparteixen empresa; si no, suggeriment |
| Una paraula mal escrita | Molet / Mulet Cateura Jordi | Suggeriment (mai automàtic) |
| Empreses amb el mateix CIF | | Fusió automàtica |
| Empreses amb el mateix nom i una altra forma jurídica | X SL / X SLP | Suggeriment |

Separar una entitat (des de la fitxa) la treu de la identitat, i aquest parell no es torna a
fusionar mai automàticament.

## Pont local (quan datoscif bloqueja el servidor)

datoscif bloqueja les IP de centres de dades: respon «Acceso restringido». Quan passa:

- el rastreig queda **BLOQUEJAT**;
- es conserva tot el que ja s'havia descarregat;
- la interfície mostra un avís.

Per fer les consultes des d'un ordinador amb una connexió normal (casa o oficina):

1. A Clio, a **El meu compte → MCP**, crea una clau personal (`clio_mcp_…`). L'usuari ha de
   tenir el permís «Investigació» d'edició.
2. A l'ordinador, amb Node.js 18 o posterior, executa:
   ```bash
   node tools/investigacio/pont-datoscif.mjs --clio https://el-teu-clio --clau clio_mcp_XXXX
   ```
3. Deixa la finestra oberta. L'script demana feina a Clio (*long polling*, sense obrir cap
   port), fa les peticions a datoscif amb la connexió de l'ordinador i retorna les
   respostes. Mentre està connectat, quan el servidor està bloquejat les peticions passen pel
   pont automàticament.
4. Al graf, «Torna-ho a provar» reprèn el rastreig.

Variables d'entorn del servidor:

| Variable | Per defecte | |
|---|---|---|
| `INVESTIGACIO_DATOSCIF_MODE` | `auto` | `auto` (directe i, si bloqueja, pont), `directe` o `pont` (sempre pel pont) |
| `INVESTIGACIO_DATOSCIF_PAUSA_MS` | `1200` | Pausa mínima entre peticions (més un soroll aleatori) |
| `INVESTIGACIO_DATOSCIF_CONCURRENCIA` | `2` | Peticions simultànies |
| `INVESTIGACIO_DATOSCIF_URL` | `https://www.datoscif.es` | Útil per a proves |

Per capturar respostes reals i ajustar els analitzadors (fixtures dels tests):
`node tools/investigacio/captura-datoscif.mjs <slug-empresa>`.

## Fonts de dades (datoscif.es, sense API pública)

| Crida | Ús |
|---|---|
| `POST /sugerencias.ajax` (`nombre`, `tipo=autocompletar`) | Cercador → slug |
| `POST /filtros.ajax` `tipo=vinculaciones` (`url`, `activo` 1/0/2, `vinculacion` 1/2/0) | Graf a 1 i 2 nivells. **Un vincle sense `hasta` és vigent**; amb `hasta`, és un mandat acabat (data de cessament). El mateix càrrec es repeteix per a cada mandat. |
| `POST /filtros.ajax` `tipo=cargos` (paginat, 10 per pàgina) | Càrrecs amb `desde`/`hasta` i actes del BORME |
| `POST /filtros.ajax` `tipo=actos` (`token` de paginació) | Actes del BORME en HTML |
| `GET /empresa/{slug}`, `GET /directivo/{slug}` | Fitxa HTML: CIF (`itemprop=taxID`), domicili, capital, telèfon, objecte social, òrgan d'administració, organigrama vigent, primera pàgina de càrrecs i d'actes, comptadors |

Les abreviatures dels càrrecs (`ADM.UNICO`, `Cons.Del.Sol`, `APODERAD.SOL`…) es normalitzen i
es classifiquen a `lib/investigacio/carrecs.ts`.

Les respostes es desen a la **memòria cau persistent** (`InvCacheFetch`) amb aquestes
caducitats:

| Dada | Caducitat |
|---|---|
| Fitxes | 30 dies |
| Actes | 14 dies |
| Vinculacions i càrrecs | 7 dies |
| Cercador | 1 dia |

Els bloquejos no es desen mai a la memòria cau.

## Arquitectura

| Peça | Fitxer |
|---|---|
| Model (Prisma) | `InvEntitat`, `InvEnllac` (amb `mandats`), `InvIdentitat`, `InvSuggerimentFusio`, `InvInvestigacio`, `InvInvestigacioEntitat` (també frontera del rastreig), `InvRastreig`, `InvActe`, `InvCacheFetch`, `InvMarca`, `InvLlistaReferencia`, `InvLlistaElement` |
| Anàlisi de respostes | `lib/investigacio/datoscif-parse.ts` (tests amb respostes reals a `__fixtures__/investigacio/`) |
| Client de xarxa | `lib/investigacio/datoscif.ts` (cua cortesa, reintents, bloqueig, memòria cau, pont) |
| Persistència | `lib/investigacio/desa.ts` |
| Rastreig | `lib/investigacio/rastreig.ts` (BFS persistent; es reprèn a `instrumentation-node.ts`) |
| Duplicats | `lib/investigacio/noms.ts`, `dedup.ts`, `identitats.ts` |
| Graf i anàlisis | `lib/investigacio/graf.ts`: camí més curt, consellers comuns, centralitat (Brandes, mostrejada per sobre de 1.500 nodes), comunitats, senyals de risc |
| Disposició | `lib/investigacio/disposicio.ts` (forces amb graella espacial; ~1 s per a 2.000 nodes, en un Web Worker) |
| Servei | `lib/investigacio/servei.ts` (compartit per l'API i l'MCP) |
| API | `app/api/investigacio/**` |
| UI | `app/(app)/investigacio/**`, `components/investigacio/**` |
| MCP | `lib/mcp-tools-investigacio.ts` |

Els vincles i les entitats són **globals**: una empresa es descarrega una sola vegada i la
comparteixen totes les investigacions. Les marques poden ser d'una investigació o globals
(per exemple, «càrrec públic»).

## Eines MCP

Permís `investigacio` (lectura o edició), comprovat a cada crida i auditat (`MCP_TOOL_CALL`).

| Tipus | Eines |
|---|---|
| Lectura | `investigacio_llistar`, `investigacio_obtenir`, `investigacio_estat_rastreig`, `investigacio_obtenir_graf` (filtres i paginació), `investigacio_cercar_datoscif`, `investigacio_cercar_entitats`, `investigacio_obtenir_entitat`, `investigacio_cronologia`, `investigacio_cami_mes_curt`, `investigacio_consellers_comuns`, `investigacio_centralitat`, `investigacio_comunitats`, `investigacio_senyals_risc`, `investigacio_llistar_duplicats`, `investigacio_llistar_marques`, `investigacio_llistes_referencia`, `investigacio_encreuar_llistes`, `investigacio_exportar` |
| Escriptura | `investigacio_crear`, `investigacio_editar`, `investigacio_iniciar_rastreig`, `investigacio_aturar_rastreig`, `investigacio_afegir_entitats`, `investigacio_enriquir_entitat`, `investigacio_fusionar`, `investigacio_separar`, `investigacio_rebutjar_duplicat`, `investigacio_recalcular_duplicats`, `investigacio_marcar`, `investigacio_treure_marca`, `investigacio_ocultar`, `investigacio_importar_llista` (permís `investigacio.llistes`), `investigacio_marcar_coincidencies` |

Eliminar una investigació només es pot fer des de la UI (permís `investigacio.eliminar`).

## Limitacions i properes passes

Vegeu [`pla.md`](./pla.md) (pla funcional) i [`disseny.md`](./disseny.md) (especificació de
disseny). Pendent:

- vigilància periòdica d'entitats amb alertes de canvis;
- anàlisi completa dels actes del BORME (ampliacions de capital, fusions) com a senyals;
- k camins alternatius;
- creuament automàtic amb fonts de contractació pública (PSCP, PLACSP).
