// ─── Jovent static data (territoris, comarques, municipis) ───────────────────

export const TERRITORIS = [
  // Noms iguals que Comarca.nom a la BD (MilitantJove.comarca es compara per text).
  // Penedès (Garraf, Alt Penedès) → BCN i Baix Penedès → TARRAGONA, com al seed històric
  // (lib/atles-ambits.ts, TERRITORI_JOVENT_*); Moianès i Lluçanès → CENTRAL; Alta Ribagorça → PIRINEU.
  { id: "BCN",       nom: "Barcelona",           comarques: ["Barcelonès", "Baix Llobregat", "Vallès Occidental", "Vallès Oriental", "Maresme", "Garraf", "Alt Penedès"] },
  { id: "CENTRAL",   nom: "Catalunya Central",   comarques: ["Bages", "Osona", "Anoia", "Berguedà", "Solsonès", "Moianès", "Lluçanès"] },
  { id: "GIRONA",    nom: "Girona",              comarques: ["Gironès", "Selva", "Alt Empordà", "Baix Empordà", "Garrotxa", "Pla de l'Estany", "Ripollès"] },
  { id: "TARRAGONA", nom: "Camp de Tarragona",   comarques: ["Tarragonès", "Baix Camp", "Alt Camp", "Conca de Barberà", "Priorat", "Baix Penedès"] },
  { id: "EBRE",      nom: "Terres de l'Ebre",    comarques: ["Baix Ebre", "Montsià", "Terra Alta", "Ribera d'Ebre"] },
  { id: "PONENT",    nom: "Ponent",              comarques: ["Segrià", "Urgell", "Noguera", "Pla d'Urgell", "Garrigues", "Segarra"] },
  { id: "PIRINEU",   nom: "Alt Pirineu i Aran",  comarques: ["Alt Urgell", "Cerdanya", "Pallars Jussà", "Pallars Sobirà", "Val d'Aran", "Alta Ribagorça"] },
] as const;

export type TerritoriId = (typeof TERRITORIS)[number]["id"];

export const MUNICIPIS_BY_COMARCA: Record<string, string[]> = {
  "Barcelonès":         ["Barcelona", "L'Hospitalet", "Badalona", "Santa Coloma de Gramenet", "Sant Adrià de Besòs"],
  "Baix Llobregat":     ["Cornellà", "Esplugues", "Sant Boi", "Viladecans", "Gavà", "Castelldefels"],
  "Vallès Occidental":  ["Sabadell", "Terrassa", "Rubí", "Cerdanyola", "Sant Cugat"],
  "Vallès Oriental":    ["Granollers", "Mollet", "Parets", "Caldes de Montbui"],
  "Maresme":            ["Mataró", "Premià de Mar", "Vilassar de Mar", "El Masnou", "Pineda de Mar"],
  "Bages":              ["Manresa", "Sant Joan de Vilatorrada", "Sant Fruitós", "Santpedor", "Navàs"],
  "Osona":              ["Vic", "Manlleu", "Torelló", "Centelles", "Roda de Ter"],
  "Anoia":              ["Igualada", "Piera", "Vilanova del Camí", "Capellades"],
  "Berguedà":           ["Berga", "Gironella", "Puig-reig", "Avià"],
  "Solsonès":           ["Solsona", "Sant Llorenç de Morunys"],
  "Gironès":            ["Girona", "Salt", "Sarrià de Ter", "Celrà"],
  "Selva":              ["Blanes", "Lloret de Mar", "Tossa de Mar", "Santa Coloma de Farners"],
  "Alt Empordà":        ["Figueres", "Roses", "Castelló d'Empúries", "L'Escala"],
  "Baix Empordà":       ["La Bisbal d'Empordà", "Palafrugell", "Palamós", "Sant Feliu de Guíxols"],
  "Garrotxa":           ["Olot", "Besalú", "Sant Joan les Fonts"],
  "Pla de l'Estany":   ["Banyoles", "Porqueres", "Cornellà del Terri"],
  "Ripollès":           ["Ripoll", "Sant Joan de les Abadesses", "Camprodon"],
  "Tarragonès":         ["Tarragona", "Salou", "Vila-seca", "Torredembarra"],
  "Baix Penedès":       ["El Vendrell", "Calafell", "Cunit"],
  "Garraf":             ["Vilanova i la Geltrú", "Sitges", "Sant Pere de Ribes", "Cubelles"],
  "Alt Penedès":        ["Vilafranca del Penedès", "Sant Sadurní d'Anoia", "Santa Margarida i els Monjos"],
  "Moianès":            ["Moià", "Castellterçol"],
  "Lluçanès":           ["Prats de Lluçanès", "Olost"],
  "Alta Ribagorça":     ["El Pont de Suert", "Vilaller"],
  "Baix Camp":          ["Reus", "Cambrils", "Riudoms", "Mont-roig del Camp"],
  "Alt Camp":           ["Valls", "Alcover", "El Pla de Santa Maria"],
  "Conca de Barberà":  ["Montblanc", "L'Espluga de Francolí", "Santa Coloma de Queralt"],
  "Priorat":            ["Falset", "Cornudella de Montsant", "Gratallops"],
  "Baix Ebre":          ["Tortosa", "Deltebre", "L'Ampolla", "L'Aldea", "Camarles"],
  "Montsià":            ["Amposta", "Alcanar", "La Ràpita", "Ulldecona"],
  "Terra Alta":         ["Gandesa", "Batea", "Corbera d'Ebre"],
  "Ribera d'Ebre":     ["Móra d'Ebre", "Flix", "Ascó", "Móra la Nova"],
  "Segrià":             ["Lleida", "Alcarràs", "Almacelles", "Aitona", "Torrefarrera"],
  "Urgell":             ["Tàrrega", "Agramunt", "Bellpuig"],
  "Noguera":            ["Balaguer", "Ponts", "Artesa de Segre"],
  "Pla d'Urgell":      ["Mollerussa", "Bellvís", "Linyola"],
  "Garrigues":          ["Les Borges Blanques", "Arbeca", "Juneda"],
  "Segarra":            ["Cervera", "Guissona", "Torà"],
  "Alt Urgell":         ["La Seu d'Urgell", "Oliana", "Organyà"],
  "Cerdanya":           ["Puigcerdà", "Bellver de Cerdanya", "Alp"],
  "Pallars Jussà":     ["Tremp", "La Pobla de Segur"],
  "Pallars Sobirà":    ["Sort", "Rialp", "Esterri d'Àneu"],
  "Val d'Aran":        ["Vielha", "Naut Aran", "Les"],
};

export const ACTIVITAT_LABELS: Record<string, string> = {
  MOLT_ACTIU: "Molt actiu",
  ACTIU:      "Actiu",
  POC_ACTIU:  "Poc actiu",
  INACTIU:    "Inactiu",
};

export const ACTIVITAT_COLORS: Record<string, string> = {
  MOLT_ACTIU: "#16A34A",
  ACTIU:      "#3B82F6",
  POC_ACTIU:  "#EAB308",
  INACTIU:    "#9AAABB",
};

export const POTENCIAL_LABELS: Record<string, string> = {
  ALT:        "Alt potencial",
  MIG:        "Potencial mig",
  BAIX:       "Baix potencial",
  NO_VALORAT: "No valorat",
};

export const ESTAT_LABELS: Record<string, string> = {
  ACTIU:  "Actiu",
  BAIXA:  "Baixa",
  SUSPES: "Suspès",
};

export const ESTAT_COLORS: Record<string, string> = {
  ACTIU:  "#16A34A",
  BAIXA:  "#0F4C81",
  SUSPES: "#EAB308",
};

export const MONTHS_CA = ["Gen", "Feb", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Oct", "Nov", "Des"];

export const ETIQUETES = [
  "Secció Jove", "Xarxes", "Formació", "Voluntari", "Portaveu",
  "Territorial", "Logística", "Premsa", "Estudiant", "Treballador",
  "Coordinador",
];

export function getTerritoriFull(id: string) {
  return TERRITORIS.find((t) => t.id === id) ?? null;
}

export function getComarcasByTerritoriId(id: string): string[] {
  const t = TERRITORIS.find((t) => t.id === id);
  return t ? [...t.comarques] : [];
}

export function getAllMunicipis(): string[] {
  return Array.from(new Set(Object.values(MUNICIPIS_BY_COMARCA).flat()));
}

export function getMunicipisByTerritoriId(id: string): string[] {
  const comarques = getComarcasByTerritoriId(id);
  return Array.from(new Set(comarques.flatMap((c) => MUNICIPIS_BY_COMARCA[c] ?? [])));
}
