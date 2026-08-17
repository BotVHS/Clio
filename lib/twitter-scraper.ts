/**
 * Servei d'importació de posts de X/Twitter via scraping no oficial
 * (paquet `@the-convocation/twitter-scraper` — la base activament mantinguda
 * de la qual deriven la majoria de forks tipus "agent-twitter-client"; sense
 * el codi de Twitter Spaces/WebRTC que no fem servir).
 *
 * ADVERTÈNCIA: no fa servir l'API oficial de X. Inicia sessió amb un compte
 * real (usuari/contrasenya) i llegeix el timeline igual que ho faria un
 * navegador. Això incompleix els Termes de Servei de X i comporta risc real
 * de bloqueig del compte — s'ha de fer servir un compte dedicat, mai el
 * compte oficial del partit. La llibreria no és oficial, la manté la
 * comunitat, i pot trencar-se sense avís quan X canviï la seva API interna.
 *
 * El timeline d'un usuari només és accessible fins als ~3.200 posts més
 * recents (limitació de la pròpia plataforma, no d'aquesta llibreria).
 *
 * Variables d'entorn:
 *  - TWITTER_SCRAPER_USERNAME  (obligatori)
 *  - TWITTER_SCRAPER_PASSWORD  (obligatori)
 *  - TWITTER_SCRAPER_EMAIL     (opcional, sovint necessari per la verificació de login)
 */

import { Scraper, type Tweet } from "@the-convocation/twitter-scraper";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { audit } from "./audit-logger";
import { decryptField } from "./database-encryption";
import { analyzePostAsync } from "./xarxes-socials-analisi";

const SESSIO_ID = "default";
/** Límit pràctic del timeline d'usuari a X, independent del mètode d'accés. */
const MAX_TWEETS = 3200;
/** Talla la importació si trobem N tweets seguits que ja teníem desats (vol dir que hem arribat als ja sincronitzats). */
const LLINDAR_JA_SINCRONITZAT = 15;
/** Petita pausa cada cert nombre de tweets per no allunyar-nos d'un patró d'ús humà. */
const TWEETS_PER_LOT = 25;
const RETARD_ENTRE_LOTS_MS = 800;

let scraperSingleton: Scraper | null = null;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function carregarCookiesDesades(): Promise<string[] | null> {
  const sessio = await prisma.twitterScraperSessio.findUnique({ where: { id: SESSIO_ID } });
  const cookies = sessio?.cookies;
  if (!Array.isArray(cookies) || cookies.length === 0) return null;
  return cookies as string[];
}

async function desarCookies(scraper: Scraper, username = "(cookies manuals)"): Promise<void> {
  const cookies = await scraper.getCookies();
  const cookieStrings = cookies.map((c) => c.toString());
  await prisma.twitterScraperSessio.upsert({
    where: { id: SESSIO_ID },
    create: { id: SESSIO_ID, cookies: cookieStrings, username, lastLogin: new Date() },
    update: { cookies: cookieStrings, username, lastLogin: new Date() },
  });
}

interface TwitterCredentials {
  username: string;
  password: string;
  email?: string;
}

/**
 * Credencials de login: prioritza les desades (xifrades) des del panell
 * d'admin i cau a les variables d'entorn si no n'hi ha cap de configurada
 * o activa a BD.
 */
async function getCredentials(): Promise<TwitterCredentials | null> {
  const cred = await prisma.xarxaSocialCredencial.findUnique({ where: { plataforma: "TWITTER" } });
  if (cred?.actiu && cred.usernameEnc && cred.passwordEnc) {
    return {
      username: decryptField(cred.usernameEnc, "twitter.username"),
      password: decryptField(cred.passwordEnc, "twitter.password"),
      email: cred.emailEnc ? decryptField(cred.emailEnc, "twitter.email") : undefined,
    };
  }

  const username = process.env.TWITTER_SCRAPER_USERNAME;
  const password = process.env.TWITTER_SCRAPER_PASSWORD;
  if (!username || !password) return null;
  return { username, password, email: process.env.TWITTER_SCRAPER_EMAIL || undefined };
}

/**
 * Retorna una instància autenticada del scraper, reutilitzant la sessió en
 * memòria i, si cal, les cookies desades a BD abans de fer login de nou
 * (cada login addicional incrementa el risc de bloqueig del compte).
 */
async function getScraper(): Promise<Scraper> {
  if (scraperSingleton && (await scraperSingleton.isLoggedIn())) {
    return scraperSingleton;
  }

  const scraper = new Scraper();

  // Prioritat: cookies de sessió ja desades (d'un login previ o importades
  // manualment des del navegador) — evita passar pel flux de login de X,
  // que és el punt més vigilat contra bots.
  const cookiesDesades = await carregarCookiesDesades();
  if (cookiesDesades) {
    try {
      await scraper.setCookies(cookiesDesades);
      if (await scraper.isLoggedIn()) {
        scraperSingleton = scraper;
        return scraper;
      }
    } catch (err) {
      logger.warn({ err }, "[twitter-scraper] Cookies desades invàlides, cal reautenticar");
    }
  }

  const credentials = await getCredentials();
  if (!credentials) {
    throw new Error(
      "Cap credencial ni cookies de X/Twitter configurades (panell d'admin → Xarxes Socials)"
    );
  }

  await scraper.login(credentials.username, credentials.password, credentials.email);
  await desarCookies(scraper, credentials.username);

  scraperSingleton = scraper;
  return scraper;
}

/**
 * Desa i verifica una sessió a partir de cookies exportades manualment d'un
 * navegador (alternativa al login automàtic quan aquest queda bloquejat per
 * Cloudflare). S'accepta el valor tal qual de la capçalera `Cookie` d'una
 * petició real a x.com (parells `nom=valor` separats per `; `).
 */
export async function verifyTwitterCookies(
  cookieHeader: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const cookies = cookieHeader
      .split(";")
      .map((c) => c.trim())
      .filter(Boolean);

    if (cookies.length === 0) {
      return { ok: false, error: "Cap cookie vàlida detectada" };
    }

    const scraper = new Scraper();
    await scraper.setCookies(cookies);

    const loggedIn = await scraper.isLoggedIn();
    if (!loggedIn) {
      return { ok: false, error: "Les cookies no semblen vàlides (sessió no reconeguda per X)" };
    }

    await desarCookies(scraper);
    scraperSingleton = scraper;
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Prova de login amb unes credencials concretes (acció "Verificar connexió"
 * del panell d'admin). Si té èxit, deixa la sessió llesta per reutilitzar-se
 * a la propera importació (evita un segon login).
 */
export async function verifyTwitterLogin(
  username: string,
  password: string,
  email?: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const scraper = new Scraper();
    await scraper.login(username, password, email || undefined);
    await desarCookies(scraper, username);
    scraperSingleton = scraper;
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

interface PostImportat {
  externalId: string;
  dataPublicacio: Date;
  textPost: string | null;
  imatgesUrl: string[];
  videoUrl: string | null;
  metadades: Record<string, unknown>;
}

function mapTweetAPost(tweet: Tweet): PostImportat | null {
  if (!tweet.id) return null;

  const dataPublicacio =
    tweet.timeParsed ?? (tweet.timestamp ? new Date(tweet.timestamp * 1000) : null);
  if (!dataPublicacio) return null;

  return {
    externalId: tweet.id,
    dataPublicacio,
    textPost: tweet.text?.trim().slice(0, 5000) || null,
    imatgesUrl: (tweet.photos ?? []).map((p) => p.url).slice(0, 10),
    videoUrl: tweet.videos?.[0]?.url ?? null,
    metadades: {
      likes: tweet.likes ?? 0,
      retweets: tweet.retweets ?? 0,
      replies: tweet.replies ?? 0,
      views: tweet.views ?? 0,
      isReply: tweet.isReply ?? false,
      isQuoted: tweet.isQuoted ?? false,
      permanentUrl: tweet.permanentUrl ?? null,
    },
  };
}

/**
 * Importa el timeline complet (fins al límit de la plataforma) d'un compte de
 * X i desa els posts nous a BD. Dissenyada per cridar-se com a fire-and-forget
 * des de l'API route. Mai propaga errors cap a l'exterior — l'estat final es
 * reflecteix a CompteSocial.syncEstat.
 *
 * Les crides successives només afegeixen posts nous: quan troba una tanda de
 * tweets que ja existeixen a BD (LLINDAR_JA_SINCRONITZAT) talla la importació,
 * ja que el timeline arriba en ordre cronològic descendent.
 */
export async function importTwitterPostsAsync(compteId: string): Promise<void> {
  let importats = 0;
  try {
    const compte = await prisma.compteSocial.findUnique({ where: { id: compteId } });
    if (!compte) {
      logger.warn({ compteId }, "[twitter-scraper] Compte no trobat");
      return;
    }
    if (compte.plataforma !== "TWITTER") {
      throw new Error(`Importació no implementada per a la plataforma ${compte.plataforma}`);
    }

    await prisma.compteSocial.update({
      where: { id: compteId },
      data: { syncEstat: "PROCESSANT", syncError: null },
    });

    const existents = new Set(
      (
        await prisma.postSocial.findMany({
          where: { compteId, externalId: { not: null } },
          select: { externalId: true },
        })
      ).map((p) => p.externalId as string)
    );

    const scraper = await getScraper();

    let processats = 0;
    let seguitsJaExistents = 0;

    for await (const tweet of scraper.getTweets(compte.handle, MAX_TWEETS)) {
      // Els retweets purs no són contingut propi del compte — s'ometen.
      if (tweet.isRetweet) continue;

      const post = mapTweetAPost(tweet);
      if (!post) continue;

      if (existents.has(post.externalId)) {
        seguitsJaExistents++;
        if (seguitsJaExistents >= LLINDAR_JA_SINCRONITZAT) break;
        continue;
      }
      seguitsJaExistents = 0;

      const created = await prisma.postSocial.create({
        data: {
          compteId,
          registratPer: "scraper",
          origen: "IMPORTAT",
          externalId: post.externalId,
          dataPublicacio: post.dataPublicacio,
          textPost: post.textPost,
          imatgesUrl: post.imatgesUrl,
          videoUrl: post.videoUrl,
          metadades: post.metadades as object,
          analisiEstat: "PENDENT",
        },
      });
      existents.add(post.externalId);
      importats++;

      // Dispara l'anàlisi IA en segon pla, igual que en la creació manual
      // (app/api/xarxes-socials/posts/route.ts) — si no, els posts importats
      // es queden a "Anàlisi pendent" per sempre.
      analyzePostAsync(created.id).catch((err) =>
        logger.error({ err, postId: created.id }, "[twitter-scraper] Error iniciant anàlisi del post importat")
      );

      processats++;
      if (processats % TWEETS_PER_LOT === 0) {
        await sleep(RETARD_ENTRE_LOTS_MS);
      }
    }

    await prisma.compteSocial.update({
      where: { id: compteId },
      data: { syncEstat: "COMPLETAT", sincronitzatAt: new Date(), syncError: null },
    });

    logger.info({ compteId, importats }, "[twitter-scraper] Importació completada");

    await audit({
      userId: null,
      userEmail: "scraper@system",
      action: "XARXES_SOCIALS_IMPORT_TWITTER",
      resource: "CompteSocial",
      resourceId: compteId,
      details: { handle: compte.handle, importats },
      outcome: "SUCCESS",
      severity: "INFO",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error({ err, compteId, importats }, "[twitter-scraper] Error important posts");

    try {
      await prisma.compteSocial.update({
        where: { id: compteId },
        data: { syncEstat: "ERROR", syncError: message.slice(0, 500) },
      });
    } catch (updateErr) {
      logger.error({ updateErr, compteId }, "[twitter-scraper] Error actualitzant estat ERROR");
    }

    await audit({
      userId: null,
      userEmail: "scraper@system",
      action: "XARXES_SOCIALS_IMPORT_TWITTER",
      resource: "CompteSocial",
      resourceId: compteId,
      details: { importats, error: message.slice(0, 300) },
      outcome: "FAILURE",
      severity: "WARN",
    });
  }
}
