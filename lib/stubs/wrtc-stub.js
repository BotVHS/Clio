/**
 * Substitut inert de `@roamhq/wrtc` (WebRTC natiu, per a Twitter Spaces).
 *
 * `@mbcse/agent-twitter-client` importa `@roamhq/wrtc` incondicionalment al
 * carregar-se, encara que només es faci servir `Scraper` (lectura de
 * timeline), no `Space` (àudio de Spaces). El binari natiu d'aquest paquet
 * no sempre està disponible (falta el prebuild per a la plataforma/arquitectura
 * concreta), i llavors el `require` original llença un error just en carregar
 * el mòdul — cosa que tombaria qualsevol ruta que importi el paquet, encara
 * que mai s'arribi a fer servir cap funcionalitat de veu.
 *
 * En lloc d'instal·lar el binari natiu (frágil, depèn de la plataforma de
 * desplegament), aquest fitxer substitueix el paquet sencer (via l'alias de
 * webpack a next.config.mjs) per un objecte inert: qualsevol propietat que
 * s'hi consulti (RTCPeerConnection, nonstandard.RTCAudioSink, etc.) retorna
 * una altra funció/classe buida, mai `undefined`, així que el `const { X } =
 * wrtc` que fa la llibreria en carregar-se no peta. Si mai s'invoqués
 * realment una funcionalitat de Spaces, fallaria de forma controlada dins
 * d'aquell codi (que no fem servir), no en carregar el mòdul.
 */
function createInertProxy() {
  const target = function InertWebRTC() {};
  return new Proxy(target, {
    get(obj, prop) {
      if (prop in obj) return obj[prop];
      return createInertProxy();
    },
  });
}

module.exports = createInertProxy();
