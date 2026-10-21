# Pla funcional del mòdul Investigació

Pla inicial elaborat abans de la implementació. L'estat actual és a [README.md](./README.md).

## Estat de cada punt

**Fet (MVP)**
- Model de dades i memòria cau persistent.
- Rastreig recursiu persistent: profunditat il·limitada i màxim de 5.000 nodes.
- Deduplicació: ordre de les paraules, variants del nom de pila, noms semblants i CIF.
- Fusionar i separar identitats.
- Camí més curt.
- Consellers comuns.
- Centralitat (grau i intermediació).
- Comunitats.
- Senyals de risc:
  - multiadministradors;
  - mateix domicili;
  - capital mínim;
  - societats administradores;
  - concursos;
  - consells compartits;
  - intermediaris.
- Llistes de referència (polítics i adjudicataris) i el seu encreuament.
- Cronologia.
- Exportació CSV, GEXF i PNG, i a Organigrama.
- Pont local.
- Eines MCP.

**Futur**
- k camins alternatius (algorisme de Yen).
- Vigilància d'entitats i alertes de canvis.
- Actes del BORME com a senyals: ampliacions de capital, fusions, canvis de domicili seguits.
- Heurística completa de societats pantalla: data de constitució, objecte social genèric,
  administrador únic.
- Porta giratòria amb finestra temporal: càrrec societari ≤ 2 anys abans o després del càrrec
  públic.
- Encreuament automàtic amb plataformes de contractació (PSCP, PLACSP).

## Deduplicació (resum de l'algorisme)

**Normalització**
- NFD, sense diacrítics, minúscules.
- `l·l` passa a `ll`, i la puntuació a espais.
- Fora les partícules: de, del, i, y, la…
- En empreses, fora també la forma jurídica: SL, SA, SLP, S.L.P.…

**Blocatge**
- Només es comparen parells que comparteixen com a mínim 2 paraules canòniques.
- Els blocs de més de 400 entitats s'ignoren, per evitar cognoms molt comuns.

**Comparació**
- Aparellament *greedy* de paraules.
- Variant del nom de pila: 0,97 punts. Inicial: 0,85. Resta de paraules: Jaro-Winkler.

**Context**
- Empresa compartida: +0,10.
- Relació a 2 salts: +0,05.

**Decisions**
- Vegeu la taula del README.
- Els parells REBUTJATS no es tornen a proposar mai.
