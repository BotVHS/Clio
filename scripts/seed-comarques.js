"use strict";
/**
 * seed-comarques.ts
 * Popula la DB amb les comarques i municipis de Catalunya.
 * Executa: npx tsx scripts/seed-comarques.ts
 */
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const prisma = new client_1.PrismaClient();
const COMARQUES = [
    // ── BCN ───────────────────────────────────────────────────────────────────────
    {
        nom: "Alt Penedès", territori: "BCN",
        municipis: [
            "Avinyonet del Penedès", "Cabrera d'Anoia", "Castellet i la Gornal", "Castellví de la Marca",
            "Font-rubí", "Gelida", "la Granada", "les Cabanyes", "Mediona", "Olèrdola", "Olesa de Bonesvalls",
            "Pacs del Penedès", "Pla del Penedès", "Pontons", "Puigdàlber", "Sant Cugat Sesgarrigues",
            "Sant Llorenç d'Hortons", "Sant Martí Sarroca", "Sant Pere de Riudebitlles", "Sant Quintí de Mediona",
            "Sant Sadurní d'Anoia", "Santa Fe del Penedès", "Santa Margarida i els Monjos", "Subirats",
            "Torrelavit", "Torrelles de Foix", "Vilafranca del Penedès", "Vilobí del Penedès",
        ],
    },
    {
        nom: "Baix Llobregat", territori: "BCN",
        municipis: [
            "Abrera", "Begues", "Castelldefels", "Castellví de Rosanes", "Cervelló", "Collbató",
            "Corbera de Llobregat", "Cornellà de Llobregat", "el Papiol", "el Prat de Llobregat",
            "Esparreguera", "Esplugues de Llobregat", "Gavà", "l'Hospitalet de Llobregat", "la Palma de Cervelló",
            "Martorell", "Molins de Rei", "Molins de Rei", "Olesa de Montserrat", "Pallejà", "Begues",
            "Sant Andreu de la Barca", "Sant Boi de Llobregat", "Sant Climent de Llobregat",
            "Sant Esteve Sesrovires", "Sant Feliu de Llobregat", "Sant Joan Despí", "Sant Just Desvern",
            "Sant Vicenç dels Horts", "Santa Coloma de Cervelló", "Torrelles de Llobregat", "Viladecans",
        ],
    },
    {
        nom: "Barcelonès", territori: "BCN",
        municipis: [
            "Badalona", "Barcelona", "l'Hospitalet de Llobregat", "Santa Coloma de Gramenet", "Sant Adrià de Besòs",
        ],
    },
    {
        nom: "Garraf", territori: "BCN",
        municipis: [
            "Canyelles", "Cubelles", "Olivella", "Sant Pere de Ribes", "Sitges", "Vilanova i la Geltrú",
        ],
    },
    {
        nom: "Maresme", territori: "BCN",
        municipis: [
            "Alella", "Arenys de Mar", "Arenys de Munt", "Argentona", "Cabrera de Mar", "Cabrils",
            "Caldes d'Estrac", "Calella", "Canet de Mar", "Dosrius", "el Masnou", "Malgrat de Mar",
            "Mataró", "Montgat", "Òrrius", "Palafolls", "Pineda de Mar", "Premià de Dalt", "Premià de Mar",
            "Sant Andreu de Llavaneres", "Sant Cebrià de Vallalta", "Sant Iscle de Vallalta",
            "Sant Pere de Vilamajor", "Sant Pol de Mar", "Sant Vicenç de Montalt", "Santa Susanna",
            "Teià", "Tiana", "Tordera", "Vilassar de Dalt", "Vilassar de Mar",
        ],
    },
    {
        nom: "Vallès Occidental", territori: "BCN",
        municipis: [
            "Badia del Vallès", "Barberà del Vallès", "Castellbisbal", "Castellar del Vallès",
            "Cerdanyola del Vallès", "Gallifa", "Matadepera", "Montcada i Reixac",
            "Palau-solità i Plegamans", "Polinyà", "Rellinars", "Ripollet", "Rubí", "Sabadell",
            "Sant Cugat del Vallès", "Sant Llorenç Savall", "Sant Quirze del Vallès",
            "Santa Perpètua de Mogoda", "Sentmenat", "Terrassa", "Ullastrell", "Vacarisses", "Viladecavalls",
        ],
    },
    {
        nom: "Vallès Oriental", territori: "BCN",
        municipis: [
            "Aiguafreda", "Bigues i Riells", "Caldes de Montbui", "Calonge de Segarra", "Campins",
            "Canovelles", "Cànoves i Samalús", "Cardedeu", "Castellcir", "Castellterçol", "Figaró-Montmany",
            "Fogars de Montclús", "Franqueses del Vallès (les)", "Garriga (la)", "Granera", "Granollers",
            "Gualba", "la Roca del Vallès", "Llinars del Vallès", "Lliçà d'Amunt", "Lliçà de Vall",
            "Mollet del Vallès", "Montmeló", "Montornès del Vallès", "Parets del Vallès", "Riells i Viabrea",
            "Sant Antoni de Vilamajor", "Sant Celoni", "Sant Esteve de Palautordera", "Sant Feliu de Codines",
            "Sant Fost de Campcentellas", "Sant Pere de Vilamajor", "Sant Quirze Safaja", "Santa Eulàlia de Ronçana",
            "Santa Maria de Martorelles", "Santa Maria de Palautordera", "Tagamanent", "Vallgorguina",
            "Vallromanes", "Vilalba Sasserra", "Vilanova del Vallès",
        ],
    },
    // ── CENTRAL ──────────────────────────────────────────────────────────────────
    {
        nom: "Anoia", territori: "CENTRAL",
        municipis: [
            "Argençola", "Bellprat",
            { nom: "Bruc (el)", sinonims: ["El Bruc"] },
            "Cabrera d'Anoia", "Calaf", "Capellades", "Carme",
            "Castellfollit de Riubregós", "Castellolí", "Copons", "Figuera (la)", "Igualada", "Jorba",
            "Llacuna (la)", "Masquefa", "Montmaneu", "Òdena", "Orpí", "Piera", "Pobla de Claramunt (la)",
            "Prats de Rei (els)", "Rubió", "Sant Martí de Tous", "Santa Margarida de Montbui",
            "Segur de Calafell", "Torre de Claramunt (la)", "Tous", "Veciana", "Vilanova del Camí",
        ],
    },
    {
        nom: "Bages", territori: "CENTRAL",
        municipis: [
            "Aguilar de Segarra", "Artés", "Avinyó", "Balsareny", "Calders", "Callús", "Cardona",
            "Castellbell i el Vilar", "Castellgalí", "Castellnou de Bages", "Estany (l')", "Fonollosa",
            "Gaià", "Manresa", "Marganell", "Moià", "Monistrol de Calders", "Monistrol de Montserrat",
            "Mura", "Navarcles", "Navàs",
            { nom: "Pont de Vilomara i Rocafort (el)", sinonims: ["El Pont de Vilomara i Rocafort"] },
            "Rajadell", "Sallent", "Sant Fruitós de Bages", "Sant Joan de Vilatorrada",
            "Sant Mateu de Bages", "Sant Salvador de Guardiola", "Sant Vicenç de Castellet",
            "Santa Maria d'Oló", "Santpedor", "Súria", "Talamanca",
        ],
    },
    {
        nom: "Berguedà", territori: "CENTRAL",
        municipis: [
            "Avià", "Bagà", "Berga", "Borredà", "Capolat", "Casserres", "Castellnou de Bages", "Cerc",
            "Espunyola (l')", "Gironella", "Gisclareny", "Guardiola de Berguedà", "Lluçà", "Montclar",
            "Montmajor", "Navès", "Nou de Berguedà (la)", "Olvan", "Pobla de Lillet (la)", "Puig-reig",
            "Quar (la)", "Sagàs", "Saldes", "Sant Jaume de Frontanyà", "Serrateix", "Vilada", "Viver i Serrateix",
        ],
    },
    {
        nom: "Moianès", territori: "CENTRAL",
        municipis: [
            "Castellcir", "Castellterçol", "Collsuspina", "Estany (l')", "Granera", "Moià",
            "Monistrol de Calders", "Sant Quirze Safaja",
        ],
    },
    {
        nom: "Osona", territori: "CENTRAL",
        municipis: [
            "Alpens", "Balenyà", "Besora (Santa Maria de)", "Brull (el)", "Calldetenes", "Centelles",
            "Espinelves", "Folgueroles", "Gurb", "l'Esquirol", "les Masies de Roda", "les Masies de Voltregà",
            "Lluçà", "Manlleu", "Malla", "Masies de Roda (les)", "Montesquiu", "Muntanyola", "Olost",
            "Oristà", "Orís", "Perafita", "Prats de Lluçanès", "Rupit i Pruit", "Sant Agustí de Lluçanès",
            "Sant Boi de Lluçanès", "Sant Bartomeu del Grau", "Sant Hipòlit de Voltregà", "Sant Julià de Vilatorta",
            "Sant Martí d'Albars", "Sant Martí de Centelles", "Sant Pere de Torelló", "Sant Quirze de Besora",
            "Sant Sadurní d'Osormort", "Sant Vicenç de Torelló", "Santa Cecília de Voltregà", "Santa Eugènia de Berga",
            "Santa Eulàlia de Riuprimer", "Seva", "Sobremunt", "Sora", "Taradell", "Tavertet", "Tavèrnoles",
            "Tona", "Torelló", "Vic", "Vidrà", "Viladrau", "Vilanova de Sau",
        ],
    },
    // Lluçanès: nova comarca aprovada 2015, segregada principalment d'Osona
    {
        nom: "Lluçanès", territori: "CENTRAL",
        municipis: [
            "Alpens", "Lluçà", "Olost", "Oristà", "Orís", "Perafita", "Prats de Lluçanès",
            "Sant Agustí de Lluçanès", "Sant Bartomeu del Grau", "Sant Boi de Lluçanès",
            "Sant Martí d'Albars", "Sobremunt", "Sora",
        ],
    },
    {
        nom: "Solsonès", territori: "CENTRAL",
        municipis: [
            "Castellnou de Bages", "Clariana de Cardener",
            { nom: "Coma i la Pedra (la)", sinonims: ["La Coma i la Pedra"] },
            "Guixers", "Lladurs", "Llobet", "Navès", "Olius", "Pinell de Solsonès", "Riner",
            "Sant Llorenç de Morunys", "Solsona", "Tiurana",
        ],
    },
    // ── GIRONA ───────────────────────────────────────────────────────────────────
    {
        nom: "Alt Empordà", territori: "GIRONA",
        municipis: [
            "Agullana", "Avinyonet de Puigventós", "Biure", "Boadella i les Escaules", "Borrassà",
            "Cabanelles", "Cabanes", "Cadaqués", "Camallera", "Cantallops", "Capmany", "Castelló d'Empúries",
            "Cistella", "Colera", "Darnius", "El Far d'Empordà", "El Port de la Selva", "Espolla", "Figueres",
            "Fortià", "Garrigàs", "Garriguella", "Hostalets de Fluvià", "Jonquera (la)", "Lladó", "Llers",
            "Maçanet de Cabrenys", "Masarac", "Mollet de Peralada", "Navata", "Ordis", "Palau de Santa Eulàlia",
            "Palau-saverdera", "Pau", "Pedret i Marzà", "Peralada", "Pont de Molins", "Pontós", "Rabós",
            "Roses", "Sant Climent Sescebes", "Sant Llorenç de la Muga", "Sant Mori", "Sant Pere Pescador",
            "Santa Llogaia d'Àlguema", "Selva de Mar (la)", "Saus, Camallera i Llampaies", "Siurana",
            "Terrades", "Torroella de Fluvià", "Vajol (la)", "Ventalló", "Vilabertran", "Vilamaniscle",
            "Vilanova de la Muga", "Vilanant", "Vila-sacra", "Vilaür", "Llançà",
        ],
    },
    {
        nom: "Baix Empordà", territori: "GIRONA",
        municipis: [
            "Agaro", "Begur", "Bellcaire d'Empordà", "Calonge i Sant Antoni", "Castell-Platja d'Aro",
            "Corçà", "Crespià", "Cruïlles, Monells i Sant Sadurní de l'Heura", "Foixà", "Fontanilles",
            "Forallac", "Gualta", "la Bisbal d'Empordà", "la Pera", "Llagostera", "Llambilles",
            "Monells", "Mont-ras", "Palafrugell", "Palamós", "Palau-sator", "Pals", "Parlavà",
            "Peratallada", "Regencós", "Rupià", "Sant Feliu de Guíxols", "Sant Joan de Palamós",
            "Santa Cristina d'Aro", "Serra de Daró", "Torrent", "Torroella de Montgrí", "Ullà",
            "Ullastret", "Ultramort", "Verges", "Vilopriu",
        ],
    },
    {
        nom: "Garrotxa", territori: "GIRONA",
        municipis: [
            "Argelaguer", "Beuda", "Besalú", "Castellfollit de la Roca", "Les Planes d'Hostoles",
            "Les Preses", "Maià de Montcal", "Mieres", "Montagut i Oix", "Olot", "Riudaura",
            "Sant Aniol de Finestres", "Sant Ferriol", "Sant Jaume de Llierca", "Sant Joan les Fonts",
            "Sant Pau de Segúries", "Santa Pau", "Tortellà", "Vall d'en Bas (la)", "Vall de Bianya (la)",
            "Vallfogona de Ripollès",
        ],
    },
    {
        nom: "Gironès", territori: "GIRONA",
        municipis: [
            "Aiguaviva", "Bescanó", "Bordils", "Breda", "Campdorà", "Cassà de la Selva", "Celrà",
            "Cervià de Ter", "Flaçà", "Fornells de la Selva", "Girona", "Juià", "Llagostera",
            "Llambilles", "Madremanya", "Quart", "Riudellots de la Selva", "Salt", "Sant Andreu Salou",
            "Sant Gregori", "Sant Joan de Mollet", "Sant Julià de Ramis", "Sant Martí de Llémena",
            "Sant Miquel de Campmajor", "Sarrià de Ter", "Sils", "Vilablareix", "Viladasens", "Vilobí d'Onyar",
        ],
    },
    {
        nom: "Pla de l'Estany", territori: "GIRONA",
        municipis: [
            "Banyoles", "Camós", "Cornellà del Terri", "Crespià", "Esponellà", "Fontcoberta",
            "Porqueres", "Sant Miquel de Campmajor", "Serinya", "Vilademuls",
        ],
    },
    {
        nom: "Ripollès", territori: "GIRONA",
        municipis: [
            "Campdevànol", "Campelles", "Camprodon", "Llanars", "Molló", "Ogassa", "Planoles", "Queralbs",
            "Ribes de Freser", "Ripoll", "Sant Joan de les Abadesses", "Sant Pau de Segúries",
            "Setcases", "Toses", "Vallfogona de Ripollès", "Vilallonga de Ter",
        ],
    },
    {
        nom: "Selva", territori: "GIRONA",
        municipis: [
            "Amer", "Anglès", "Arbúcies", "Blanes", "Breda", "Caldes de Malavella", "Cassà de la Selva",
            "Fogars de la Selva", "Hostalric", "Lloret de Mar", "Maçanet de la Selva",
            "Massanes", "Riudarenes", "Riudellots de la Selva", "Sant Hilari Sacalm",
            "Sant Julià del Llor i Bonmatí", "Santa Coloma de Farners",
            "Sils", "Tossa de Mar", "Vidreres", "Vilobí d'Onyar",
        ],
    },
    {
        nom: "Cerdanya", territori: "GIRONA",
        municipis: [
            "Alp", "Bolvir", "Das", "Fontanals de Cerdanya", "Ger", "Guils de Cerdanya",
            "Isòvol", "Lles de Cerdanya", "Llívia", "Meranges", "Montellà i Martinet",
            "Prullans", "Puigcerdà", "Riu de Cerdanya", "Urús",
        ],
    },
    // ── TARRAGONA ────────────────────────────────────────────────────────────────
    {
        nom: "Alt Camp", territori: "TARRAGONA",
        municipis: [
            "Aiguamúrcia", "Alcover", "Bràfim", "Cabra del Camp", "el Milà", "la Masó",
            "la Nou de Gaià", "la Pobla de Mafumet", "la Pobla de Montornès", "la Riba",
            "les Piles", "Nulles", "Pla de Santa Maria (el)", "Puigpelat", "Querol", "Rodonyà",
            { nom: "Rourell (el)", sinonims: ["El Rourell"] },
            "Vallmoll", "Valls", "Vila-rodona",
        ],
    },
    {
        nom: "Baix Camp", territori: "TARRAGONA",
        municipis: [
            "Aleixar (l')", "Alforja", "Almoster", "Arbolí", "Botarell", "Cambrils", "Capafonts",
            "Castellvell del Camp", "Colldejou", "Duesaigües", "les Borges del Camp", "Montbrió del Camp",
            "Mont-roig del Camp", "Maspujols", "Pratdip", "Reus", "Riudecanyes", "Riudoms",
            "Selva del Camp (la)", "Vandellòs i l'Hospitalet de l'Infant", "Vilanova d'Escornalbou",
            "Vinyols i els Arcs",
        ],
    },
    {
        nom: "Baix Penedès", territori: "TARRAGONA",
        municipis: [
            "Albinyana", "Arboç (l')", "Banyeres del Penedès", "Bellvei", "Bisbal del Penedès (la)",
            "Bonastre", "Calafell", "Cunit", "Llorenç del Penedès", "Masllorenç", "Montmell (el)",
            "Sant Jaume dels Domenys", "Santa Oliva", "Vendrell (el)",
        ],
    },
    {
        nom: "Conca de Barberà", territori: "TARRAGONA",
        municipis: [
            "Barberà de la Conca", "Blancafort",
            { nom: "Espluga de Francolí (l')", sinonims: ["L'Espluga de Francolí", "Espluga de Francolí"] },
            "Forès", "Llorac",
            "Montblanc", "Passanant i Belltall", "Pira", "Pont de Segura (el)", "Rocafort de Queralt",
            "Santa Coloma de Queralt", "Sarral", "Savallà del Comtat", "Senan", "Solivella",
            "Vallclara", "Vilaverd", "Vilanova de Prades", "Vimbodí i Poblet",
        ],
    },
    {
        nom: "Priorat", territori: "TARRAGONA",
        municipis: [
            "Bellmunt del Priorat", "Bi", "Cabacés", "Capçanes", "Cornudella de Montsant",
            "el Molar", "Falset", "Gratallops", "Guiamets (els)", "la Figuera", "la Morera de Montsant",
            "la Torre de Fontaubella", "la Vilella Alta", "la Vilella Baixa", "Lloà", "Margalef",
            "Marçà", "Masroig (el)", "Poboleda", "Porrera", "Pradell de la Teixeta", "Ulldemolins",
        ],
    },
    {
        nom: "Tarragonès", territori: "TARRAGONA",
        municipis: [
            "Altafulla", "Canonja (la)", "Constantí", "el Catllar", "el Morell", "els Pallaresos",
            "Creixell", "Ferran", "Figuerola del Camp", "Garidells (els)", "la Nou de Gaià",
            { nom: "Riera de Gaià (la)", sinonims: ["La Riera de Gaià"] },
            "la Secuita", "les Pobles", "Nulles", "Perafort", "Pobla de Mafumet (la)",
            "Renau", "Roda de Berà", "Salomó", "Salou", "Tarragona", "Torredembarra", "Vallmoll",
            "Vilabella", "Vilallonga del Camp", "Vilaseca",
        ],
    },
    // ── EBRE ──────────────────────────────────────────────────────────────────────
    {
        nom: "Baix Ebre", territori: "EBRE",
        municipis: [
            "Aldover", "Alfara de Carles", "Amposta", "Benifallet", "Camarles", "Deltebre",
            "Duesaigües", "el Perelló", "Flix", "Ginestar", "Godall", "Jesús", "la Ràpita",
            "l'Aldea", "l'Ametlla de Mar", "l'Ampolla", "Paüls", "Rasquera", "Riba-roja d'Ebre",
            "Tivenys", "Tortosa", "Xerta",
        ],
    },
    {
        nom: "Montsià", territori: "EBRE",
        municipis: [
            "Alcanar", "Amposta", "els Muntells", "Freginals", "Godall", "la Galera", "la Sénia",
            "Mas de Barberans", "Masdenverge", "Rossell", "Sant Carles de la Ràpita", "Sant Jaume d'Enveja",
            "Santa Bàrbara", "Ulldecona",
        ],
    },
    {
        nom: "Ribera d'Ebre", territori: "EBRE",
        municipis: [
            "Ascó", "Benissanet", "Flix", "Garcia", "Ginestar", "la Palma d'Ebre", "la Torre de l'Espanyol",
            "Miravet", "Móra d'Ebre", "Móra la Nova", "Pratdip", "Rasquera", "Riba-roja d'Ebre",
            "Tivissa", "Vinebre",
        ],
    },
    {
        nom: "Terra Alta", territori: "EBRE",
        municipis: [
            "Arnes", "Batea", "Bot", "Caseres", "Corbera d'Ebre", "el Pinell de Brai",
            "Fatarella (la)", "Gandesa", "Horta de Sant Joan", "la Pobla de Massaluca",
            "Nonasp", "Prat de Comte", "Vilalba dels Arcs",
        ],
    },
    // ── PONENT ───────────────────────────────────────────────────────────────────
    {
        nom: "Alt Urgell", territori: "PONENT",
        municipis: [
            "Alàs i Cerc", "Arsèguel", "Bassella", "Cabó", "Cava", "el Castello de Farfanya",
            "Fígols i Alinyà", "Josa i Tuixén", "la Seu d'Urgell", "les Valls de Valira",
            "Montferrer i Castellbò", "Oliana", "Organyà", "Os de Civís", "Peramola",
            "Ribera d'Urgellet", "Riu de Cerdanya", "Sendes", "Tàrrega",
            { nom: "Vansa i Fórnols", sinonims: ["La Vansa i Fórnols"] },
        ],
    },
    {
        nom: "Garrigues", territori: "PONENT",
        municipis: [
            "Alamús (els)", "Arbeca", "Artesa de Lleida", "Bellaguarda", "Borges Blanques (les)",
            "Cervià de les Garrigues", "el Cogul", "el Vilosell", "Esplugues de Francolí", "Fulleda",
            "Granadella (la)", "Granyena de les Garrigues", "Juncosa", "Juneda", "la Floresta",
            "les Borges Blanques", "l'Albi", "Llardecans", "Maials", "Margalef", "Omellons (els)",
            "Pobla de la Granadella (la)", "Puiggròs", "Tarrés", "Tornabous", "Vinaixa",
        ],
    },
    {
        nom: "Noguera", territori: "PONENT",
        municipis: [
            "Àger", "Albesa", "Algerri", "Almenar", "Artesa de Segre", "Balaguer", "Baronia de Rialb (la)",
            "Bellcaire d'Urgell", "Camarasa", "Castelló de Farfanya", "Cubells", "Foradada",
            "Gavet de la Conca", "Ivars de Noguera", "Llimiana", "Menarguens", "Montgai",
            "Oliola", "Os de Balaguer", "Penelles", "Ponts", "Preixens", "Puigverd d'Agramunt",
            "Règim", "Sant Llorenç de Montgai", "Santa Maria de Meià", "Tiurana", "Tossal (el)",
            "Torrelameu", "Vallfogona de Balaguer", "Vilanova de la Sal", "Vilanova de Meià",
        ],
    },
    {
        nom: "Pla d'Urgell", territori: "PONENT",
        municipis: [
            "Barbens", "Bellpuig", "Bellvís", "Castellnou de Seana", "Fondarella", "Golmés",
            "Ivars d'Urgell", "Linyola", "Miralcamp", "Mollerussa",
            { nom: "Palau d'Anglesola (el)", sinonims: ["El Palau d'Anglesola"] },
            "Poal (el)", "Sidamon", "Torregrossa", "Vilanova de Bellpuig", "Vilanova de Segrià",
        ],
    },
    {
        nom: "Segarra", territori: "PONENT",
        municipis: [
            "Biosca", "Cervera", "Estaràs", "Freixenet de Segarra", "Guissona", "Ivorra",
            "Massoteres", "Montoliu de Segarra", "Montornès de Segarra", "Nalec", "Pallerols del Cantó",
            "Plans de Sió (els)", "Prats de Rei (els)", "Sant Guim de Freixenet", "Sant Guim de la Plana",
            "Sant Ramon", "Sanaüja", "Sedó", "Talavera", "Tarroja de Segarra", "Torrefeta i Florejacs",
            "Torà",
        ],
    },
    {
        nom: "Segrià", territori: "PONENT",
        municipis: [
            "Aitona", "Alamús (els)", "Albatàrrec", "Alcanó", "Alcarràs", "Alcoletge", "Alfarràs",
            "Alfés", "Alguaire", "Almatret", "Almacelles", "Alpicat", "Artesa de Lleida", "Aspa",
            "Bell-lloc d'Urgell", "Benavent de Segrià", "Corbins", "Gimenells i el Pla de la Font",
            "Granja d'Escarp (la)", "Juneda", "l'Albagés", "la Portella", "la Saïdia", "la Sonega",
            "Lleida", "Maials", "Massalcoreig", "Menàrguens", "Montoliu de Lleida", "Puigverd de Lleida",
            "Rosselló", "Sarroca de Lleida", "Seròs", "Soses", "Sudanell", "Sunyer", "Torrefarrera",
            "Torres de Segre", "Vilanova de la Barca", "Vilanova de Segrià",
        ],
    },
    {
        nom: "Urgell", territori: "PONENT",
        municipis: [
            "Agramunt", "Anglesola", "Belianes", "Bellveí", "Castellserà", "Ciutadilla", "Guimerà",
            "Maldà", "Nalec", "Òdena", "Ossó de Sió", "Preixana", "Puigverd d'Agramunt", "Rocafort de Queralt",
            "Sant Martí de Riucorb", "Tàrrega", "Tornabous", "Verdú", "Vilagrassa",
        ],
    },
    // ── PIRINEU ──────────────────────────────────────────────────────────────────
    {
        nom: "Alta Ribagorça", territori: "PIRINEU",
        municipis: [
            "Barruera", "Durro", "el Pont de Suert", "Éssera", "la Torre de Capdella", "Sarroca de Bellera",
            "Senterada", "Vall de Boí (la)", "Vilaller",
        ],
    },
    {
        nom: "Pallars Jussà", territori: "PIRINEU",
        municipis: [
            "Abella de la Conca", "Aramunt", "Areny de Noguera", "Baronia de Sant Oïsme",
            "Castell de Mur", "Conca de Dalt", "Gavet de la Conca", "Isona i Conca Dellà",
            "la Pobla de Segur", "Llimiana", "Sarroca de Bellera", "Senterada", "Talarn",
            "Tremp", "Torre de Capdella (la)", "Vall de Flors (la)", "Vilamitjana",
        ],
    },
    {
        nom: "Pallars Sobirà", territori: "PIRINEU",
        municipis: [
            "Alins", "Alt Àneu", "Baix Pallars", "Esterri d'Àneu", "Esterri de Cardós",
            "Farrera", "Gavàs", "la Guingueta d'Àneu", "Lladorre", "Llavorsí", "Naut Aran",
            "Rialp", "Ribera de Cardós", "Soriguera", "Sort", "Tírvia", "Vall de Cardós (la)",
        ],
    },
    {
        nom: "Val d'Aran", territori: "PIRINEU",
        municipis: [
            "Arres", "Bausen", "Bòrdes (es)", "Canejan", "Es Bòrdes", "Esterri d'Àneu",
            "Naut Aran", "Vielha e Mijaran", "Valhermoso",
        ],
    },
];
async function main() {
    var _a, _b;
    console.log("Seeding comarques i municipis...");
    let totalComarques = 0;
    let totalMunicipis = 0;
    let totalSinonims = 0;
    for (const c of COMARQUES) {
        const comarca = await prisma.comarca.upsert({
            where: { nom_territori: { nom: c.nom, territori: c.territori } },
            update: {},
            create: { nom: c.nom, territori: c.territori },
        });
        totalComarques++;
        // Sinònims de la comarca
        for (const sinonim of (_a = c.sinonims) !== null && _a !== void 0 ? _a : []) {
            await prisma.comarcaSinonim.upsert({
                where: { nom: sinonim },
                update: { comarcaId: comarca.id },
                create: { nom: sinonim, comarcaId: comarca.id },
            });
            totalSinonims++;
        }
        for (const entry of c.municipis) {
            const nomMunicipi = typeof entry === "string" ? entry : entry.nom;
            const sinonims = typeof entry === "string" ? [] : ((_b = entry.sinonims) !== null && _b !== void 0 ? _b : []);
            const municipi = await prisma.municipi.upsert({
                where: { nom_comarcaId: { nom: nomMunicipi, comarcaId: comarca.id } },
                update: {},
                create: { nom: nomMunicipi, comarcaId: comarca.id },
            });
            totalMunicipis++;
            for (const sinonim of sinonims) {
                await prisma.municipiSinonim.upsert({
                    where: { nom: sinonim },
                    update: { municipiId: municipi.id },
                    create: { nom: sinonim, municipiId: municipi.id },
                });
                totalSinonims++;
            }
        }
    }
    console.log(`✅ ${totalComarques} comarques, ${totalMunicipis} municipis i ${totalSinonims} sinònims inserits/verificats.`);
}
main()
    .catch((e) => { console.error(e); process.exit(1); })
    .finally(() => prisma.$disconnect());
