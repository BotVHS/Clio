# WhatsApp: milers de fitxers `pre-key-*`, `lid-mapping-*`… al servidor

## Què són i per què hi eren

Són l'estat d'autenticació del bot de WhatsApp (Baileys, `useMultiFileAuthState`): un
fitxer JSON per clau (`creds.json`, `pre-key-<n>.json`, `session-*.json`,
`lid-mapping-<n>[_reverse].json`, `sender-key-*.json`, `app-state-sync-*.json`,
`device-list-*.json`, `tctoken-*.json`…). Clio els escrivia a `<cwd>/whatsapp-storage`,
és a dir, `/app/whatsapp-storage` dins del contenidor.

- **Per què a l'arrel del projecte.** El `docker-compose.yml` del repositori no munta
  `whatsapp-storage`: sense cap muntatge, la sessió viuria dins del contenidor i es
  perdria a cada `docker compose up` amb una imatge nova. Si al servidor apareixen al
  costat del YAML és que el compose del servidor munta el directori del projecte com a
  carpeta de la sessió (p. ex. `- ./:/app/whatsapp-storage` o `- .:/app/whatsapp-storage`):
  tot el que Baileys escriu a `/app/whatsapp-storage` va a parar al costat del YAML.
  Ho pots comprovar amb l'ordre del pas 0.
- **Per què tants.** Baileys no esborra mai la majoria de claus:
  - *pre-keys*: cada cop que el servidor de WhatsApp diu que no en té cap, Baileys en
    genera i en puja 812 de nous; només s'esborra el que un contacte consumeix. Els que
    el servidor ha descartat queden al disc per sempre (per això hi ha ids com 1514 i
    molt més alts).
  - *lid-mapping*: dos fitxers per contacte (número ↔ LID, i `_reverse`), mai esborrats.
  - *session*, *device-list*, *tctoken*: un per contacte o dispositiu.
  - *sender-key*: un per grup i participant (Baileys desxifra els missatges dels grups
    encara que el bot no hi respongui).
  - *app-state-sync-key*: les claus que WhatsApp va rotant, mai esborrades.

## Què fa ara Clio

- L'estat es guarda a **PostgreSQL** (taula `WhatsAppAuthClau`, una fila per clau,
  mateix JSON que els fitxers). Entra a les còpies de seguretat de la BD i ja no crea cap
  carpeta `whatsapp-storage`.
- **En arrencar**, si troba fitxers antics amb `creds.json` a `/app/whatsapp-storage`, a
  `/app` o als directoris de `WHATSAPP_AUTH_DIR_ANTIC` (separats per comes), els
  importa, comprova que `creds.json` i totes les claus són a la BD i després **mou**
  els fitxers a `copia-whatsapp-auth-<data>/` dins del mateix directori. No n'esborra
  cap. La sessió vinculada es manté: no cal tornar a escanejar el QR.
- Si la BD ja té una sessió, no importa ni mou res (ho diu al registre).
- Un cop al dia esborra de la BD els pre-keys obsolets: es conserven els últims 1624
  pre-keys pujats (`WHATSAPP_PREKEYS_A_CONSERVAR`), els que encara no s'han pujat,
  `creds` i totes les altres claus.
- Desconnectar el bot des de Clio esborra l'estat de la BD (com abans esborrava la carpeta).

## Ordres al servidor

Substitueix `/ruta/del/projecte` per la carpeta on hi ha el `docker-compose.yml`. Les
ordres són per al compose del NAS (servei `app`, contenidor `clio-app`).

### 0. Diagnòstic (no canvia res)

```sh
cd /ruta/del/projecte
ls | wc -l                                   # quants fitxers hi ha
ls | grep -c '^pre-key-'                     # quants pre-keys
docker inspect clio-app --format '{{range .Mounts}}{{.Source}} -> {{.Destination}}{{println}}{{end}}'
```

Mira si alguna línia acaba en `-> /app/whatsapp-storage` (o `-> /app`):

- **Cas A** (el més probable): la carpeta del projecte (o una de seva) està muntada com a
  `/app/whatsapp-storage`. Aquests fitxers són la sessió en ús. Segueix els passos 1 a 6.
- **Cas B**: cap muntatge cap a `whatsapp-storage`. La sessió en ús és dins del
  contenidor i els fitxers de l'arrel són restes d'una execució antiga. Fes el pas 1, el
  pas B i continua pel pas 3.

### 1. Atura l'aplicació i fes una còpia de seguretat

```sh
cd /ruta/del/projecte
docker compose stop app
find . -maxdepth 1 -type f \( -name 'creds.json' -o -name 'pre-key-*.json' -o -name 'session-*.json' \
  -o -name 'sender-key-*.json' -o -name 'app-state-sync-*.json' -o -name 'lid-mapping-*.json' \
  -o -name 'device-list-*.json' -o -name 'tctoken-*.json' -o -name 'identity-key-*.json' \) -print0 \
  | tar czf ../whatsapp-auth-copia-$(date +%Y%m%d-%H%M).tar.gz --null -T -
ls -lh ../whatsapp-auth-copia-*.tar.gz
```

La còpia conté les claus de la sessió de WhatsApp: guarda-la en un lloc privat.

### B. Només en el cas B: treu la sessió en ús del contenidor

```sh
docker cp clio-app:/app/whatsapp-storage ./whatsapp-storage-viu
```

i, per a la primera arrencada amb la versió nova, afegeix al servei `app` del
`docker-compose.yml`:

```yaml
    volumes:
      - ./whatsapp-storage-viu:/app/whatsapp-storage
```

### 2. (Opcional) Simulació de la neteja

Amb la imatge nova ja descarregada (`docker compose pull app`):

```sh
docker run --rm -v "$PWD":/dades --entrypoint node ghcr.io/botvhs/clio:latest \
  scripts/whatsapp-neteja-fitxers.mjs /dades
```

Diu quants fitxers hi ha de cada tipus i quins mouria. No toca res.

### 3. Arrenca la versió nova (la migració és automàtica)

```sh
docker compose pull app
docker compose up -d app
docker compose logs -f app | grep -i whatsapp
```

Has de veure `Estat antic importat a la BD i fitxers moguts a la còpia` (amb el nombre
d'importats). Comprova a Clio (WhatsApp) que l'estat és «Connectat» i envia un missatge
de prova al bot. Si el bot estava activat, es reconnecta sol en arrencar.

### 4. Comprova que l'arrel ha quedat neta

```sh
ls | wc -l
docker run --rm -v "$PWD":/dades --entrypoint node ghcr.io/botvhs/clio:latest \
  scripts/whatsapp-neteja-fitxers.mjs /dades
```

En el cas A ha de dir 0 fitxers de Baileys. En el cas B hi quedaran les restes antigues:
mou-les a una carpeta de còpia (no s'esborra res) amb

```sh
docker compose stop app
docker run --rm -v "$PWD":/dades --entrypoint node ghcr.io/botvhs/clio:latest \
  scripts/whatsapp-neteja-fitxers.mjs /dades --aplica
docker compose start app
```

L'script s'atura si `creds.json` s'ha modificat fa menys de 5 minuts (vol dir que el
contenidor encara l'està fent servir); `--força` ho salta.

### 5. Treu el muntatge, que ja no cal

Esborra del `docker-compose.yml` la línia que munta `/app/whatsapp-storage` (la del cas A
o la `./whatsapp-storage-viu` del cas B) i:

```sh
docker compose up -d app
```

### 6. Quan tot funcioni uns dies

Esborra les carpetes `copia-whatsapp-auth-*` (i `whatsapp-storage-viu` del cas B).
Conserva el `.tar.gz` del pas 1 en un lloc segur o esborra'l també.

## Script `scripts/whatsapp-neteja-fitxers.mjs`

```
node scripts/whatsapp-neteja-fitxers.mjs [DIRECTORI] [--aplica] [--nomes-obsolets] [--conserva=N] [--força]
```

- Sense opcions: **simulació** (no toca res).
- `--aplica`: mou tots els fitxers de Baileys a `copia-whatsapp-auth-<data>/`.
- `--nomes-obsolets`: només mou els pre-keys obsolets (per a una instal·lació que encara
  faci servir els fitxers); conserva `creds.json`, sessions, lid-mappings i els últims
  1624 pre-keys (`--conserva=N`).
- Només toca fitxers amb nom de Baileys (mai el YAML, el `.env`…), no és recursiu i no
  esborra res.

## Variables d'entorn

| Variable | Per defecte | Ús |
|---|---|---|
| `WHATSAPP_AUTH_DIR_ANTIC` | (buida) | Directoris addicionals (separats per comes) on buscar l'estat antic en arrencar |
| `WHATSAPP_PREKEYS_A_CONSERVAR` | `1624` | Pre-keys que es conserven per sota de l'últim pujat a la purga diària |
