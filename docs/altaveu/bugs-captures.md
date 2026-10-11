# Bugs trobats en fer les captures de l'app real (pendents de la fase de revisió)

1. **Cap exportació pot acabar en un projecte nou**: `lib/altaveu/render/feina.ts` crida `ensureDir(resolvePhysicalPath(exportsRel))`, però `ensureDir` (`lib/drive-storage.ts`) crea el directori *pare*; `exports/` no es crea i el `fs.rename` falla (ENOENT) al 97 %.
2. **Miniatures d'imatges 404**: `app/api/altaveu/recursos/[id]/media/[tipus]/route.ts` rebutja `poster` per als recursos IMATGE, tot i que `prepImatge` el genera i `recursResum` en publica el `posterUrl`.
3. **El logo de la marca no surt al visor** (sí a l'exportació): `projecteDetall` (`lib/altaveu/db.ts`) no inclou `marca.logoRecursId` als recursos, i `escena.ts` no el troba.
4. **El visor no carrega les fonts d'Altaveu**: res no enllaça `public/fonts/altaveu/fonts.css`; el ganxo en «Archivo Black» es pinta amb una font genèrica.
5. **Transcripció de l'editor mostra «SPEAKER_04»** en lloc del regidor conegut: `components/altaveu/editor/TranscripcioSync.tsx`.
6. **Menú contextual del ple fora de pantalla** (intermitent): `components/altaveu/rapid/TornContextMenu.tsx`, el `useLayoutEffect` de posició s'executa abans de tenir la mida final.

Menors: rectangle blanc residual al visor en redimensionar; a mòbil, el hover de la galeria aplica la previsualització a totes les miniatures; la insígnia «Exportacions» compta també mitjans en preparació; «Exportats 0» quan l'exportació més recent és en curs. Fora d'Altaveu: `/api/dashboard` dona 500 sense Meilisearch/Redis.
