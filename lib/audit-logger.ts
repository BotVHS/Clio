/**
 * Servei d'auditoria conforme a ISO/IEC 27001:2022 (A.8.15) i ISO/IEC 27002:2022 (§8.15).
 *
 * Requisits coberts:
 *  - Identificació de l'usuari i la sessió
 *  - Marca de temps UTC no modificable
 *  - Classificació per severitat i resultat
 *  - Captura d'IP i User-Agent
 *  - Persistència en BD relacional amb índexs optimitzats
 *  - Protecció contra manipulació: signatura HMAC-SHA256 encadenada (hash chain)
 *  - Fallada silenciosa (mai trenca el flux de l'aplicació)
 *
 * La retenció d'aquests registres es gestiona a lib/log-retention.ts i s'executa
 * de forma programada des d'instrumentation-node.ts.
 */

import { prisma } from "./prisma";
import { generateLogSignature } from "./audit-log-integrity";
import type { LogOutcome, LogSeverity } from "@prisma/client";
import type { NextRequest } from "next/server";
import { contextImpersonacio } from "./impersonacio-context";

// ─── Accions normalitzades ────────────────────────────────────────────────────
// Format: RECURS_VERB. Tota operació rellevant per a la seguretat ha de tenir
// una acció aquí i emetre's efectivament (vegeu __tests__/audit-coverage.test.ts).

export type AuditAction =
  // ── Autenticació i sessió ──────────────────────────────────────────────────
  | "AUTH_LOGIN"
  | "AUTH_LOGOUT"
  | "AUTH_LOGIN_FAILED"
  | "AUTH_LOGIN_RATE_LIMITED"
  | "TOKEN_REVOKED"
  | "SESSION_REJECTED"
  | "SESSION_REVOKED_SELF"
  | "TWO_FACTOR_ENABLED"
  | "TWO_FACTOR_DISABLED"
  | "TWO_FACTOR_LOGIN_SUCCESS"
  | "TWO_FACTOR_LOGIN_FAILED"
  | "TWO_FACTOR_BACKUP_CODE_USED"
  | "TWO_FACTOR_BACKUP_CODES_REGENERATED"
  | "TWO_FACTOR_WEBAUTHN_REMOVED"
  | "TWO_FACTOR_DEVICE_REMEMBERED"
  | "TWO_FACTOR_TRUSTED_DEVICE_REVOKED"
  | "TWO_FACTOR_SKIPPED_TRUSTED_DEVICE"
  | "PASSWORD_RESET_REQUESTED"
  | "PASSWORD_RESET_LIMIT_REACHED"
  | "PASSWORD_RESET_COMPLETED"
  | "PASSWORD_RESET_FAILED"
  // ── Seguretat transversal ──────────────────────────────────────────────────
  // Nota: el bloqueig per CSRF es resol al middleware (Edge Runtime), on Prisma
  // no està disponible; per això no té acció pròpia i es registra al log del servidor.
  | "PASSWORD_CHANGED"
  | "PASSWORD_POLICY_REJECTED"
  | "ACCOUNT_LOCKED"
  | "ACCOUNT_UNLOCKED"
  | "PRIVILEGE_ESCALATION_BLOCKED"
  // ── Auditoria (metaregistre) ───────────────────────────────────────────────
  | "AUDIT_LOGS_VIEW"
  | "AUDIT_INTEGRITY_CHECK"
  | "AUDIT_TAMPERING_DETECTED"
  | "AUDIT_RETENTION_CLEANUP"
  | "BACKUP_CREATED"
  | "BACKUP_RESTORE_DRILL"
  | "BACKUP_IMPORTED"
  | "BACKUP_RESTORED"
  // ── Usuaris (admin) ────────────────────────────────────────────────────────
  | "USER_LIST"
  | "USER_CREATE"
  | "USER_UPDATE"
  | "USER_DELETE"
  | "USER_ROLE_CHANGE"
  | "USER_ACTIVATED"
  | "USER_DEACTIVATED"
  | "USER_MCP_ONLY_ENABLED"
  | "USER_MCP_ONLY_DISABLED"
  // ── MASTER: impersonació (lib/impersonacio-server.ts) ──────────────────────
  | "MASTER_IMPERSONACIO_INICI"
  | "MASTER_IMPERSONACIO_FI"
  // ── Permisos ───────────────────────────────────────────────────────────────
  | "MODULE_ACCESS_DENIED"
  | "USER_PERMISSIONS_UPDATE"
  | "PERMISSION_DENIED"
  // ── Intervencions ──────────────────────────────────────────────────────────
  | "INTERVENCIO_LIST"
  | "INTERVENCIO_VIEW"
  | "INTERVENCIO_CREATE"
  | "INTERVENCIO_UPDATE"
  | "INTERVENCIO_DELETE"
  // ── Comissions ─────────────────────────────────────────────────────────────
  | "COMISSIO_LIST"
  | "COMISSIO_CREATE"
  // ── Perfil propi (autoservei) ────────────────────────────────────────────────
  | "USER_PROFILE_UPDATE"
  // ── Cerca ──────────────────────────────────────────────────────────────────
  | "CERCA_SEARCH"
  | "CERCA_IA_SEARCH"
  | "CERCA_IA_HISTORIAL"
  | "CERCA_UNIVERSAL_SEARCH"
  | "CERCA_UNIVERSAL_IA_SEARCH"
  // ── Importació i processament ──────────────────────────────────────────────
  | "IMPORT_INTERVENCIONS"
  | "EMBEDDINGS_GENERATE"
  | "DATA_EXPORT"
  // ── Parlament ──────────────────────────────────────────────────────────────
  | "PARLAMENT_SYNC"
  | "PARLAMENT_SEARCH"
  | "PARLAMENT_SAVE"
  | "PARLAMENT_PERSONS_LIST"
  | "PARLAMENT_PERSONS_CREATE"
  | "PARLAMENT_PERSONS_DELETE"
  | "PARLAMENT_EXTRACT_TEXTS"
  | "PARLAMENT_REEXTRACT"
  // ── Propostes de resolució ─────────────────────────────────────────────────
  | "PROPOSTA_CREATE"
  | "PROPOSTA_UPDATE"
  | "PROPOSTA_DELETE"
  | "PROPOSTA_IMPORT"
  | "PROPOSTA_PROCESS_AI"
  // ── Municipi / Decrets d'Alcaldia ──────────────────────────────────────────
  | "MUNICIPI_DECRET_IMPORT"
  | "MUNICIPI_JUNTA_IMPORT"
  | "MUNICIPI_JUNTA_DELETE"
  | "MUNICIPI_PREPARACIO_CREATE"
  | "MUNICIPI_PREPARACIO_UPDATE"
  | "MUNICIPI_PREPARACIO_DELETE"
  | "MUNICIPI_PREPARACIO_INFORME"
  | "MUNICIPI_PREPARACIO_INFORME_PDF"
  | "MUNICIPI_PREPARACIO_CONCLUSIONS"
  | "MUNICIPI_PREPARACIO_CONCLUSIONS_UPDATE"
  | "MUNICIPI_PREPARACIO_CONCLUSIONS_PDF"
  | "MUNICIPI_PREPARACIO_CONCLUSIONS_DOSSIER_VIEW"
  // Reunions del grup municipal
  | "MUNICIPI_REUNIO_CREATE"
  | "MUNICIPI_REUNIO_UPDATE"
  | "MUNICIPI_REUNIO_DELETE"
  | "MUNICIPI_REUNIO_ACCES_UPDATE"
  | "MUNICIPI_REUNIO_PARTICIPANT_UPDATE"
  | "MUNICIPI_REUNIO_GRUPS_UPDATE"
  | "MUNICIPI_REUNIO_RECURS_ADD"
  | "MUNICIPI_REUNIO_RECURS_UPDATE"
  | "MUNICIPI_REUNIO_RECURS_DELETE"
  | "MUNICIPI_REUNIO_RECURS_DOWNLOAD"
  | "MUNICIPI_REUNIO_AUDIO_UPLOAD"
  | "MUNICIPI_REUNIO_AUDIO_DELETE"
  | "MUNICIPI_REUNIO_AUDIO_PLAY"
  | "MUNICIPI_REUNIO_AUDIO_DOWNLOAD"
  | "MUNICIPI_REUNIO_TRANSCRIPCIO"
  | "MUNICIPI_REUNIO_TRANSCRIPCIO_ACCIO"
  | "MUNICIPI_REUNIO_TRANSCRIPCIO_CORRECCIO"
  | "MUNICIPI_REUNIO_TRANSCRIPCIO_RESTAURAR"
  | "MUNICIPI_REUNIO_TRANSCRIPCIO_EXPORT"
  | "MUNICIPI_REUNIO_PARLANTS_UPDATE"
  | "MUNICIPI_REUNIO_PREVIA"
  | "MUNICIPI_REUNIO_CONCLUSIONS"
  | "MUNICIPI_REUNIO_CONCLUSIONS_VERIFICAR"
  | "MUNICIPI_REUNIO_DOSSIER_VIEW"
  | "MUNICIPI_REUNIO_EXPORT"
  // Programa electoral de l'espai municipal
  | "MUNICIPI_PROGRAMA_CREATE"
  | "MUNICIPI_PROGRAMA_UPDATE"
  | "MUNICIPI_PROGRAMA_DELETE"
  | "MUNICIPI_PROGRAMA_ESTAT_CHANGE"
  | "MUNICIPI_PROGRAMA_EIX_CHANGE"
  | "MUNICIPI_PROGRAMA_PUNT_CREATE"
  | "MUNICIPI_PROGRAMA_PUNT_UPDATE"
  | "MUNICIPI_PROGRAMA_PUNT_DELETE"
  | "MUNICIPI_PROGRAMA_PUNT_ESTAT_CHANGE"
  | "MUNICIPI_PROGRAMA_ELEMENT_CREATE"
  | "MUNICIPI_PROGRAMA_ELEMENT_UPDATE"
  | "MUNICIPI_PROGRAMA_ELEMENT_DELETE"
  | "MUNICIPI_PROGRAMA_FITXER_UPLOAD"
  | "MUNICIPI_PROGRAMA_FITXER_DOWNLOAD"
  | "MUNICIPI_PROGRAMA_TEXT_DEFINITIU_SAVE"
  | "MUNICIPI_PROGRAMA_VERSIO_RESTORE"
  | "MUNICIPI_PROGRAMA_COMENTARI_CREATE"
  | "MUNICIPI_PROGRAMA_COMENTARI_UPDATE"
  | "MUNICIPI_PROGRAMA_COMENTARI_DELETE"
  | "MUNICIPI_PROGRAMA_IA_GENERATE"
  | "MUNICIPI_PROGRAMA_EXPORT"
  | "MUNICIPI_DECRET_VIEW"
  | "MUNICIPI_DECRET_DELETE"
  | "MUNICIPI_DECRET_BULK_DELETE"
  | "MUNICIPI_DECRET_PROCESS_AI"
  | "MUNICIPI_DECRET_ANALISI"
  // ── Municipi / Plens (transcripcions de YouTube) ──────────────────────────
  | "MUNICIPI_PLE_CREATE"
  | "MUNICIPI_PLE_UPDATE"
  | "MUNICIPI_PLE_DELETE"
  | "MUNICIPI_PLE_DOCUMENT_UPLOAD"
  | "MUNICIPI_PLE_DOCUMENT_DELETE"
  | "MUNICIPI_PLE_INFORME_PDF"
  | "MUNICIPI_PLE_ACCIO"
  | "MUNICIPI_GRUP_CREATE"
  | "MUNICIPI_GRUP_UPDATE"
  | "MUNICIPI_GRUP_DELETE"
  | "MUNICIPI_REGIDOR_CREATE"
  | "MUNICIPI_REGIDOR_UPDATE"
  | "MUNICIPI_REGIDOR_DELETE"
  | "MUNICIPI_REGIDOR_RELLEU"
  | "MUNICIPI_REGIDOR_CANVI_GRUP"
  | "MUNICIPI_REGIDOR_REATRIBUIR"
  | "MUNICIPI_REGIDOR_DOCUMENT_UPLOAD"
  | "MUNICIPI_REGIDOR_DOCUMENT_DELETE"
  | "MUNICIPI_REGIDOR_PERFIL_IA"
  | "MUNICIPI_REGIDOR_INFORME_PDF"
  // ── Espais municipals compartimentats ─────────────────────────────────────
  // ── Espais parlamentaris (mòdul Parlament) ───────────────────────────────
  | "PARLAMENT_ACCESS_DENIED"
  | "ESPAI_PARLAMENTARI_CREATE"
  | "ESPAI_PARLAMENTARI_DELETE"
  | "PARLAMENT_MEMBRE_ADD"
  | "PARLAMENT_MEMBRE_UPDATE"
  | "PARLAMENT_MEMBRE_REMOVE"
  | "PARLAMENT_ROL_CREATE"
  | "PARLAMENT_ROL_UPDATE"
  | "PARLAMENT_ROL_DELETE"
  | "PARLAMENT_CONFIG_UPDATE"
  | "PARLAMENT_CONFIG_IA_UPDATE"
  | "PARLAMENT_AUDITORIA_VIEW"
  | "PARLAMENT_AUDITORIA_EXPORT"
  | "PARLAMENT_SPRINT_CREATE"
  | "PARLAMENT_SPRINT_UPDATE"
  | "PARLAMENT_SPRINT_INICIAR"
  | "PARLAMENT_SPRINT_TANCAR"
  | "PARLAMENT_SPRINT_DELETE"
  | "PARLAMENT_COLUMNES_UPDATE"
  | "PARLAMENT_TASCA_CREATE"
  | "PARLAMENT_TASCA_UPDATE"
  | "PARLAMENT_TASCA_DELETE"
  | "PARLAMENT_TASCA_DUPLICATE"
  | "PARLAMENT_TASCA_LOT"
  | "PARLAMENT_TASCA_COMENTARI_CREATE"
  | "PARLAMENT_COMENTARI_MODERAT"
  | "PARLAMENT_SUBTASCA_CREATE"
  | "PARLAMENT_SUBTASCA_UPDATE"
  | "PARLAMENT_SUBTASCA_DELETE"
  | "PARLAMENT_SUBTASCA_CONVERTIR"
  | "PARLAMENT_COMPOSICIO_IMPORT"
  | "PARLAMENT_COMPOSICIO_UPDATE"
  | "PARLAMENT_COMPOSICIO_DELETE"
  | "PARLAMENT_SYNC_RUN"
  | "PARLAMENT_SYNC_HISTORIC"
  | "PARLAMENT_SYNC_CARREGA"
  | "PARLAMENT_SYNC_CARREGA_ATURA"
  | "PARLAMENT_SYNC_CANCEL"
  | "PARLAMENT_SYNC_CONFIG_UPDATE"
  | "PARLAMENT_INICIATIVA_SEGUIR"
  | "PARLAMENT_INICIATIVA_UPDATE"
  | "PARLAMENT_INICIATIVA_REFRESH"
  | "PARLAMENT_MEMBRE_SUSPES"
  | "PARLAMENT_MEMBRE_REACTIVAT"
  | "PARLAMENT_MEMBRE_OVERRIDE_CREATE"
  | "PARLAMENT_MEMBRE_OVERRIDE_UPDATE"
  | "PARLAMENT_MEMBRE_OVERRIDE_DELETE"
  | "PARLAMENT_ROL_MATRIU_EXPORT"
  | "PARLAMENT_PERMISOS_VIEW"
  | "PARLAMENT_PERMISOS_SIMULAR"
  | "PARLAMENT_CERCA_INDEX_RUN"
  | "PARLAMENT_CERCA_INDEX_CANCEL"
  | "PARLAMENT_CERCA_DESADA_CREATE"
  | "PARLAMENT_CERCA_DESADA_DELETE"
  | "PARLAMENT_TRANSCRIPCIO_IA_RUN"
  | "PARLAMENT_TRANSCRIPCIO_IA_PARLANT"
  | "PARLAMENT_TRANSCRIPCIO_IA_CAMPANYA"
  | "PARLAMENT_TRANSCRIPCIO_IA_REVISIO"
  | "PARLAMENT_TRANSCRIPCIO_IA_REVISIO_APLICA"
  | "PARLAMENT_TRANSCRIPCIO_IA_VERSIO"
  | "PARLAMENT_ANALISI_IA_RUN"
  | "PARLAMENT_ANALISI_IA_CANCEL"
  | "PARLAMENT_ANALISI_IA_CONFIG"
  | "PARLAMENT_ANALISI_IA_ACCEPT"
  | "PARLAMENT_ANALISI_IA_REJECT"
  | "PARLAMENT_ANALISI_IA_EDIT"
  | "PARLAMENT_COMPROMIS_UPDATE"
  | "PARLAMENT_DADES_BRUTES_VIEW"
  | "PARLAMENT_DADES_BRUTES_DOWNLOAD"
  | "MUNICIPI_ACCESS_DENIED"
  | "ESPAI_MUNICIPAL_CREATE"
  | "ESPAI_MUNICIPAL_UPDATE"
  | "ESPAI_MUNICIPAL_DELETE"
  | "MUNICIPI_USUARI_CREATE"
  | "MUNICIPI_USUARI_PASSWORD_RESET"
  | "MUNICIPI_USUARI_REACTIVAT"
  | "MUNICIPI_COMENTARI_MODERAT"
  | "MUNICIPI_MEMBRE_ADD"
  | "MUNICIPI_MEMBRE_UPDATE"
  | "MUNICIPI_MEMBRE_REMOVE"
  | "MUNICIPI_ROL_CREATE"
  | "MUNICIPI_ROL_UPDATE"
  | "MUNICIPI_ROL_DELETE"
  | "MUNICIPI_SPRINT_CREATE"
  | "MUNICIPI_SPRINT_UPDATE"
  | "MUNICIPI_SPRINT_INICIAR"
  | "MUNICIPI_SPRINT_TANCAR"
  | "MUNICIPI_SPRINT_DELETE"
  | "MUNICIPI_TASCA_DELETE"
  | "MUNICIPI_TASCA_LOT"
  | "MUNICIPI_COLUMNES_UPDATE"
  | "MUNICIPI_TASCA_CREATE"
  | "MUNICIPI_TASCA_UPDATE"
  | "MUNICIPI_TASCA_DUPLICATE"
  | "MUNICIPI_TASCA_COMENTARI_CREATE"
  | "MUNICIPI_SUBTASCA_CREATE"
  | "MUNICIPI_SUBTASCA_UPDATE"
  | "MUNICIPI_SUBTASCA_DELETE"
  | "MUNICIPI_SUBTASCA_CONVERTIR"
  // ── Espais municipals: cobertura completa (lib/municipi-audit.ts) ─────────
  | "MUNICIPI_PREPARACIO_AUTOSELECCIO"
  | "MUNICIPI_PREPARACIO_DOCUMENT_UPLOAD"
  | "MUNICIPI_PREPARACIO_DOCUMENT_UPDATE"
  | "MUNICIPI_PREPARACIO_DOCUMENT_DELETE"
  | "MUNICIPI_PREPARACIO_DOCUMENT_DOWNLOAD"
  | "MUNICIPI_PREPARACIO_DOSSIER_VIEW"
  | "MUNICIPI_PREPARACIO_XAT"
  | "MUNICIPI_PREPARACIO_XAT_DELETE"
  | "MUNICIPI_CONEIXEMENT_TEXT_CREATE"
  | "MUNICIPI_CONEIXEMENT_TEXT_UPDATE"
  | "MUNICIPI_CONEIXEMENT_TEXT_DELETE"
  | "MUNICIPI_CONEIXEMENT_TEXT_DOWNLOAD"
  | "MUNICIPI_CONEIXEMENT_MOCIO_CREATE"
  | "MUNICIPI_CONEIXEMENT_MOCIO_UPDATE"
  | "MUNICIPI_CONEIXEMENT_MOCIO_DELETE"
  | "MUNICIPI_CONEIXEMENT_MOCIO_DOWNLOAD"
  | "MUNICIPI_CONEIXEMENT_MOCIO_EXTRACT"
  | "MUNICIPI_MOCIO_CREATE"
  | "MUNICIPI_MOCIO_UPDATE"
  | "MUNICIPI_MOCIO_DELETE"
  | "MUNICIPI_MOCIO_DUPLICATE"
  | "MUNICIPI_MOCIO_IA"
  | "MUNICIPI_MOCIO_RESTORE"
  | "MUNICIPI_MOCIO_EXPORT"
  | "MUNICIPI_MOCIO_ARCHIVE"
  | "MUNICIPI_MOCIO_ADJUNT_UPLOAD"
  | "MUNICIPI_MOCIO_ADJUNT_DELETE"
  | "MUNICIPI_MOCIO_ADJUNT_DOWNLOAD"
  | "MUNICIPI_MOCIO_DOSSIER_VIEW"
  | "MUNICIPI_MOCIO_CONFIG_UPDATE"
  | "MUNICIPI_PLE_DOCUMENT_DOWNLOAD"
  | "MUNICIPI_PLE_DOCUMENT_UPDATE"
  | "MUNICIPI_PLE_INDEX_ENQUEUE"
  | "MUNICIPI_PLE_CERCA"
  | "MUNICIPI_ANALISI_ACCEPT"
  | "MUNICIPI_ANALISI_REJECT"
  | "MUNICIPI_COMPROMIS_UPDATE"
  | "MUNICIPI_REGIDOR_DOCUMENT_DOWNLOAD"
  | "MUNICIPI_REGIDOR_PERFIL_VIEW"
  | "MUNICIPI_REGIDOR_FITXA_VIEW"
  | "MUNICIPI_JUNTA_ANALISI_ENQUEUE"
  | "MUNICIPI_JUNTA_FITXER_DOWNLOAD"
  | "MUNICIPI_JUNTA_CERCA"
  | "MUNICIPI_CERCA"
  | "MUNICIPI_CONFIG_IA_UPDATE"
  | "MUNICIPI_ATLES_VINCLE"
  | "MUNICIPI_ATLES_DESVINCLE"
  | "MUNICIPI_AUDITORIA_VIEW"
  | "MUNICIPI_AUDITORIA_EXPORT"
  // ── Altaveu: projectes, marques i plantilles (app/api/altaveu/**, paquet A) ──
  | "ALTAVEU_PROJECTE_CREATE"
  | "ALTAVEU_PROJECTE_UPDATE"
  | "ALTAVEU_PROJECTE_DELETE"
  | "ALTAVEU_PROJECTE_DUPLICATE"
  | "ALTAVEU_PROJECTE_ARCHIVE"
  | "ALTAVEU_PROJECTE_RESTORE"
  | "ALTAVEU_PROJECTE_SUBTITOLS"
  | "ALTAVEU_PROJECTE_TRANSFER"
  | "ALTAVEU_PROJECTE_MEMBRES_UPDATE"
  | "ALTAVEU_MARCA_CREATE"
  | "ALTAVEU_MARCA_UPDATE"
  | "ALTAVEU_MARCA_DELETE"
  | "ALTAVEU_PLANTILLA_CREATE"
  | "ALTAVEU_PLANTILLA_UPDATE"
  | "ALTAVEU_PLANTILLA_DELETE"
  | "ALTAVEU_RECURS_CREATE"
  | "ALTAVEU_RECURS_UPDATE"
  | "ALTAVEU_RECURS_DELETE"
  | "ALTAVEU_RECURS_ACCIO"
  // ── Altaveu: exportacions i render (app/api/altaveu/**, paquet B) ──
  | "ALTAVEU_EXPORT_CREATE"
  | "ALTAVEU_EXPORT_PREVIEW"
  | "ALTAVEU_EXPORT_CANCEL"
  | "ALTAVEU_EXPORT_RETRY"
  | "ALTAVEU_EXPORT_DELETE"
  | "ALTAVEU_EXPORT_DOWNLOAD"
  // ── Altaveu v3 · P7: col·laboració i control (G1-G6) ──
  | "ALTAVEU_COMENTARI_CREATE"
  | "ALTAVEU_COMENTARI_UPDATE"
  | "ALTAVEU_COMENTARI_DELETE"
  | "ALTAVEU_COMENTARI_EXTERN"
  | "ALTAVEU_APROVACIO"
  | "ALTAVEU_CONFIGURACIO_UPDATE"
  | "ALTAVEU_ENLLAC_REVISIO_CREATE"
  | "ALTAVEU_ENLLAC_REVISIO_REVOKE"
  | "ALTAVEU_ENLLAC_REVISIO_ACCES"
  | "ALTAVEU_BLOQUEIG_PREN"
  | "ALTAVEU_PUBLICACIO_CREATE"
  | "ALTAVEU_PUBLICACIO_UPDATE"
  | "ALTAVEU_PUBLICACIO_DELETE"
  | "ALTAVEU_MANIFEST_DOWNLOAD"
  | "ALTAVEU_EXPORT_BLOQUEJADA"
  // v3 (B4/B10/E3/E11): actius d'Altaveu (LUTs, fonts, Lottie, predefinits)
  | "ALTAVEU_ACTIU_CREATE"
  | "ALTAVEU_ACTIU_UPDATE"
  | "ALTAVEU_ACTIU_DELETE"
  // Altaveu · MCP (lib/mcp-tools-altaveu.ts): escriptures fetes per un client MCP i revisió de propostes
  | "ALTAVEU_MCP_PROJECTE_CREATE"
  | "ALTAVEU_MCP_EDICIO"
  | "ALTAVEU_MCP_RECURS_CREATE"
  | "ALTAVEU_MCP_EXPORT"
  | "ALTAVEU_MCP_PROPOSTA"
  | "ALTAVEU_PROPOSTA_ACCEPT"
  | "ALTAVEU_PROPOSTA_DISCARD"
  // Investigació (vinculacions societàries de datoscif; lib/investigacio/api.ts)
  | "INVESTIGACIO_CREATE"
  | "INVESTIGACIO_UPDATE"
  | "INVESTIGACIO_DELETE"
  | "INVESTIGACIO_EXPORT"
  | "INVESTIGACIO_RASTREIG"
  | "INVESTIGACIO_FUSIO"
  | "INVESTIGACIO_SEPARACIO"
  | "INVESTIGACIO_MARCA"
  | "INVESTIGACIO_AFEGIR"
  | "INVESTIGACIO_ENCREUAMENT"
  | "INVESTIGACIO_ENRIQUIR"
  | "INVESTIGACIO_LLISTA_IMPORT"
  | "INVESTIGACIO_LLISTA_DELETE"
  | "INVESTIGACIO_PONT_CONNECT"
  // ── Institucions / Diputacions ──────────────────────────────────────────────
  | "INSTITUCIONS_SYNC_RUN"
  | "INSTITUCIONS_TASCA_LLANCADA"
  | "INSTITUCIONS_TASCA_CANCELLADA"
  | "INSTITUCIONS_CONFIG_UPDATE"
  // Admin → Sistema: servidor local de GPU (qui transcriu, model de la correcció)
  | "SISTEMA_SERVEI_LOCAL_CONFIG"
  | "INSTITUCIONS_ALERTA_UPDATE"
  | "INSTITUCIONS_CERCA_GUARDADA"
  | "DIPUTACIO_CARREC_CREATE"
  | "DIPUTACIO_CARREC_UPDATE"
  | "DIPUTACIO_CARREC_DELETE"
  | "DIPUTACIO_AGENDA_CREATE"
  | "DIPUTACIO_AGENDA_UPDATE"
  | "DIPUTACIO_AGENDA_DELETE"
  | "DIPUTACIO_ANALISI_GENERATE"
  | "DIPUTACIO_IA_QUERY"
  // ── Premsa ─────────────────────────────────────────────────────────────────
  | "PREMSA_TERME_CREATE"
  | "PREMSA_TERME_UPDATE"
  | "PREMSA_TERME_DELETE"
  | "PREMSA_PERIODIC_CREATE"
  | "PREMSA_PERIODIC_UPDATE"
  | "PREMSA_PERIODIC_DELETE"
  | "PREMSA_CRON_RUN"
  // ── Manteniment ────────────────────────────────────────────────────────────
  | "MEILISEARCH_REINDEX"
  // ── Xarxes Socials ─────────────────────────────────────────────────────────
  | "XARXES_SOCIALS_COMPTES_LIST"
  | "XARXES_SOCIALS_COMPTE_VIEW"
  | "XARXES_SOCIALS_COMPTE_CREATE"
  | "XARXES_SOCIALS_COMPTE_DELETE"
  | "XARXES_SOCIALS_POSTS_LIST"
  | "XARXES_SOCIALS_POST_VIEW"
  | "XARXES_SOCIALS_POST_CREATE"
  | "XARXES_SOCIALS_POST_DELETE"
  | "XARXES_SOCIALS_POST_ANALISI"
  | "XARXES_SOCIALS_POST_UPDATE"
  | "XARXES_SOCIALS_IMPORT_TWITTER"
  | "XARXES_SOCIALS_CREDENCIAL_SAVE"
  | "XARXES_SOCIALS_CREDENCIAL_VERIFY"
  // ── Drive / Arxius ─────────────────────────────────────────────────────────
  | "DRIVE_NODE_LIST"
  | "DRIVE_NODE_VIEW"
  | "DRIVE_FOLDER_CREATE"
  | "DRIVE_FILE_UPLOAD"
  | "DRIVE_FILE_DOWNLOAD"
  | "DRIVE_NODE_RENAME"
  | "DRIVE_NODE_MOVE"
  | "DRIVE_NODE_DELETE"
  | "DRIVE_NODE_RESTORE"
  | "DRIVE_NODE_STAR"
  | "DRIVE_SEARCH"
  | "DRIVE_IA_PROCESS"
  | "DRIVE_IA_ASK"
  | "DRIVE_COMMENT_CREATE"
  | "DRIVE_QUOTA_UPDATE"
  | "DRIVE_TRASH_EMPTY"
  | "DRIVE_NODE_UPDATE"
  | "DRIVE_NODE_DUPLICATE"
  | "DRIVE_VERSION_RESTORE"
  | "DRIVE_SHARE_CREATE"
  | "DRIVE_SHARE_DELETE"
  | "DRIVE_SHARE_ACCESS"
  | "DRIVE_SHARE_ACCESS_FAILED"
  | "DRIVE_LINK_CREATE"
  | "DRIVE_LINK_DELETE"
  | "DRIVE_OWNER_TRANSFER"
  | "DRIVE_LECTURA_CREATE"
  | "DRIVE_LECTURA_DELETE"
  | "DRIVE_LECTURA_CONFIRM"
  | "DRIVE_NODE_ESTAT"
  | "DRIVE_TASCA_CREATE"
  | "DRIVE_TASCA_UPDATE"
  | "DRIVE_TASCA_DELETE"
  | "DRIVE_VIGILANCIA_CREATE"
  | "DRIVE_VIGILANCIA_UPDATE"
  | "DRIVE_VIGILANCIA_DELETE"
  // ── Jovent ─────────────────────────────────────────────────────────────────
  | "JOVENT_MILITANT_CREATE"
  | "JOVENT_MILITANT_UPDATE"
  | "JOVENT_MILITANT_BAIXA"
  | "JOVENT_MILITANT_IMPORT"
  | "JOVENT_MILITANT_DELETE"
  | "JOVENT_MILITANT_BULK_UPDATE"
  | "JOVENT_PERMIS_ASSIGN"
  | "JOVENT_PERMIS_REVOKE"
  | "JOVENT_OBJECTIU_UPDATE"
  | "JOVENT_INFORME_VIEW"
  | "JOVENT_SPRINT_CREATE"
  | "JOVENT_SPRINT_UPDATE"
  | "JOVENT_SPRINT_INICIAR"
  | "JOVENT_SPRINT_TANCAR"
  | "JOVENT_SPRINT_DELETE"
  | "JOVENT_COLUMNES_UPDATE"
  | "JOVENT_TASCA_CREATE"
  | "JOVENT_TASCA_UPDATE"
  | "JOVENT_TASCA_DELETE"
  | "JOVENT_TASCA_DUPLICATE"
  | "JOVENT_TASCA_LOT"
  | "JOVENT_TASCA_COMENTARI_CREATE"
  | "JOVENT_COMENTARI_MODERAT"
  | "JOVENT_SUBTASCA_CREATE"
  | "JOVENT_SUBTASCA_UPDATE"
  | "JOVENT_SUBTASCA_DELETE"
  | "JOVENT_SUBTASCA_CONVERTIR"
  // ── Organigrama ────────────────────────────────────────────────────────────
  | "ORGANIGRAMA_CREATE"
  | "ORGANIGRAMA_UPDATE"
  | "ORGANIGRAMA_DUPLICATE"
  | "ORGANIGRAMA_DELETE"
  | "ORGANIGRAMA_VERSION_CREATE"
  | "ORGANIGRAMA_VERSION_RESTORE"
  | "ORGANIGRAMA_SHARE_CREATE"
  | "ORGANIGRAMA_SHARE_REVOKE"
  | "ORGANIGRAMA_PUBLIC_VIEW"
  | "ORGANIGRAMA_ATLES_CREATE"
  | "ORGANIGRAMA_ATLES_SYNC"
  | "ORGANIGRAMA_ATLES_DESVINCLE"
  // ── Atles d'implantació territorial ────────────────────────────────────────
  | "ATLES_IMPLANTACIO_UPDATE"
  | "ATLES_ORGAN_CREATE"
  | "ATLES_ORGAN_UPDATE"
  | "ATLES_ORGAN_DELETE"
  | "ATLES_ORGANIGRAMA_GENERATE"
  | "ATLES_CARREC_CREATE"
  | "ATLES_CARREC_UPDATE"
  | "ATLES_CARREC_REMOVE"
  | "ATLES_PERSONA_CREATE"
  | "ATLES_PERSONA_UPDATE"
  | "ATLES_PERSONA_DELETE"
  | "ATLES_PERSONA_VIEW"
  | "ATLES_PERSONA_CONTACTE_VIEW"
  | "ATLES_PERSONES_LIST"
  | "ATLES_ELECCIO_CREATE"
  | "ATLES_ELECCIO_UPDATE"
  | "ATLES_CANDIDATURA_CREATE"
  | "ATLES_CANDIDATURA_UPDATE"
  | "ATLES_CANDIDATS_UPDATE"
  | "ATLES_REGIDOR_CREATE"
  | "ATLES_REGIDOR_UPDATE"
  | "ATLES_REGIDOR_DELETE"
  | "ATLES_REGIDORS_SYNC"
  | "ATLES_OBJECTIU_CREATE"
  | "ATLES_OBJECTIU_UPDATE"
  | "ATLES_OBJECTIU_DELETE"
  | "ATLES_ACTIVITAT_CREATE"
  | "ATLES_ACTIVITAT_UPDATE"
  | "ATLES_ACTIVITAT_DELETE"
  | "ATLES_RECOMPTE_CREATE"
  | "ATLES_ALERTA_GESTIO"
  | "ATLES_ALERTES_NOTIFICA"
  | "ATLES_CATALEG_CREATE"
  | "ATLES_CATALEG_UPDATE"
  | "ATLES_CATALEG_DELETE"
  | "ATLES_ABAST_ASSIGN"
  | "ATLES_ABAST_REVOKE"
  | "ATLES_IMPORT"
  | "ATLES_EXPORT"
  | "ATLES_INFORME_PDF"
  | "ATLES_CONCILIACIO_APPLY"
  // ── Grups d'usuaris ────────────────────────────────────────────────────────
  | "GRUP_CREATE"
  | "GRUP_UPDATE"
  | "GRUP_DELETE"
  | "GRUP_MEMBRE_ADD"
  | "GRUP_MEMBRE_REMOVE"
  | "GRUP_MEMBRE_ROL"
  // ── Territori (comarques i municipis) ──────────────────────────────────────
  | "COMARCA_CREATE"
  | "COMARCA_UPDATE"
  | "COMARCA_DELETE"
  | "MUNICIPI_CREATE"
  | "MUNICIPI_UPDATE"
  | "MUNICIPI_DELETE"
  // ── WhatsApp ───────────────────────────────────────────────────────────────
  | "WHATSAPP_CONNECT"
  | "WHATSAPP_DISCONNECT"
  | "WHATSAPP_MESSAGE_SEND"
  // ── Alertes sistema ────────────────────────────────────────────────────────
  | "ALERT_CREATE"
  | "ALERT_UPDATE"
  | "ALERT_DELETE"
  // MCP (accés extern per IA)
  | "MCP_APIKEY_CREATE"
  | "MCP_APIKEY_UPDATE"
  | "MCP_APIKEY_REVOKE"
  | "MCP_OAUTH_GRANT_UPDATE"
  | "MCP_AUTH_FAILED"
  | "MCP_TOOL_CALL"
  // MCP OAuth 2.1 (claude.ai web i altres clients OAuth)
  | "MCP_OAUTH_CLIENT_REGISTER"
  | "MCP_OAUTH_AUTHORIZE"
  | "MCP_OAUTH_TOKEN_ISSUE"
  | "MCP_OAUTH_TOKEN_REFRESH"
  | "MCP_OAUTH_TOKEN_REVOKE"
  | "MCP_OAUTH_AUTH_FAILED"
  // Base de Coneixement
  | "CONEIXEMENT_DOCUMENT_UPLOAD"
  | "CONEIXEMENT_DOCUMENT_UPDATE"
  | "CONEIXEMENT_DOCUMENT_DELETE"
  | "CONEIXEMENT_DOCUMENT_DOWNLOAD"
  | "CONEIXEMENT_DOCUMENT_REGENERATE_TITOL"
  // Terminis parlamentaris (agenda)
  | "TERMINI_CREATE"
  | "TERMINI_UPDATE"
  | "TERMINI_DELETE"
  | "TERMINI_DOCUMENT_LINK"
  | "TERMINI_DOCUMENT_UNLINK"
  | "TERMINI_DOSSIER_DOWNLOAD"
  // Drive: etiquetes de confidencialitat (lib/drive-classificacio.ts)
  | "DRIVE_CLASSIFICATION_CHANGE"
  | "DRIVE_POLICY_BLOCKED"
  | "DRIVE_ENCRYPTION_JOB"
  // Alertes d'accés anòmal (lib/anomaly-detector.ts) i retenció legal del Drive (lib/drive-retencio.ts)
  | "SECURITY_ALERT_CREATE"
  | "SECURITY_ALERT_RESOLVE"
  | "SECURITY_SESSIONS_REVOKED"
  | "DRIVE_LEGAL_HOLD_SET"
  | "DRIVE_LEGAL_HOLD_RELEASE"
  | "DRIVE_RETENTION_UPDATE"
  | "DRIVE_RETENTION_PURGE"
  // Drive: marca d'aigua i traça de filtracions
  | "DRIVE_WATERMARK_UPDATE"
  | "DRIVE_TRACE_LOOKUP"
  // RGPD (dades personals al Drive i sol·licituds d'interessats)
  | "DRIVE_REDACTION"
  | "DRIVE_PERSONAL_DATA_PUBLIC_SHARE"
  | "GDPR_REQUEST_CREATE"
  | "GDPR_REQUEST_UPDATE"
  | "GDPR_REQUEST_EXPORT"
  | "GDPR_ERASURE_PLAN"
  // Drive: col·leccions intel·ligents i espais de treball
  | "DRIVE_COLLECCIO_CREATE"
  | "DRIVE_COLLECCIO_UPDATE"
  | "DRIVE_COLLECCIO_DELETE"
  | "DRIVE_ESPAI_CREATE"
  | "DRIVE_ESPAI_UPDATE"
  | "DRIVE_ESPAI_DELETE"
  // Drive: eines de comunicació (retalls de premsa, argumentaris, adaptacions per canal)
  | "PREMSA_DESA_DRIVE"
  | "DRIVE_ARGUMENTARI_CREATE"
  | "DRIVE_ADAPTACIO_GENERATE"
  | "DRIVE_ADAPTACIO_UPDATE"
  // ── Dia D ───────────────────────────────────────────────────────────────────
  | "DIAD_ELECCIO_CREATE"
  | "DIAD_ELECCIO_UPDATE"
  | "DIAD_ELECCIO_ESTAT_CHANGE"
  | "DIAD_ELECCIO_IA_EXTERNA_CHANGE"
  | "DIAD_CANDIDATURA_CREATE"
  | "DIAD_CANDIDATURA_UPDATE"
  | "DIAD_CANDIDATURA_DELETE"
  | "DIAD_COLEGI_CREATE"
  | "DIAD_COLEGI_UPDATE"
  | "DIAD_COLEGI_DELETE"
  | "DIAD_MESA_CREATE"
  | "DIAD_MESA_UPDATE"
  | "DIAD_MESA_DELETE"
  | "DIAD_IMPORT_MESES"
  | "DIAD_IMPORT_PERSONES"
  | "DIAD_IMPORT_RESULTATS"
  | "DIAD_PERSONA_CREATE"
  | "DIAD_PERSONA_UPDATE"
  | "DIAD_PERSONA_DELETE"
  | "DIAD_PERSONA_DADES_VIEW"
  | "DIAD_ASSIGNACIO_CREATE"
  | "DIAD_ASSIGNACIO_UPDATE"
  | "DIAD_ASSIGNACIO_DELETE"
  | "DIAD_TERMINI_FORCAT"
  | "DIAD_COORDINACIO_CREATE"
  | "DIAD_COORDINACIO_UPDATE"
  | "DIAD_COORDINACIO_DELETE"
  | "DIAD_ACCES_GENERAT"
  | "DIAD_ACCES_REVOCAT"
  | "DIAD_ACCES_FALLIT"
  | "DIAD_ACCES_BLOQUEJAT"
  | "DIAD_SESSIO_INICI"
  | "DIAD_SESSIO_FI"
  | "DIAD_CHECKIN"
  | "DIAD_CHECKLIST_UPDATE"
  | "DIAD_PARTICIPACIO"
  | "DIAD_INCIDENCIA_CREATE"
  | "DIAD_INCIDENCIA_UPDATE"
  | "DIAD_INCIDENCIA_FOTO_UPLOAD"
  | "DIAD_SOLLICITUD_CREATE"
  | "DIAD_SOLLICITUD_UPDATE"
  | "DIAD_SOLLICITUD_CANCEL"
  | "DIAD_TRIATGE"
  | "DIAD_ESCALAT"
  | "DIAD_FIL_MISSATGE"
  | "DIAD_MISSATGE_DIFUSIO"
  | "DIAD_ALERTA_ACK"
  | "DIAD_ACTA_UPLOAD"
  | "DIAD_ACTA_IA"
  | "DIAD_ACTA_VALIDADA"
  | "DIAD_ACTA_REPROCESSAR"
  | "DIAD_RECOMPTE_UPDATE"
  | "DIAD_MISSATGE_CURT"
  | "DIAD_FITXER_VIEW"
  | "DIAD_EXPORT"
  | "DIAD_DOSSIER_PDF"
  | "DIAD_SIMULACRE"
  | "DIAD_MOSTRA_PVT"
  | "DIAD_PURGA_DADES";

export interface AuditLogParams {
  userId?: string | null;
  userEmail?: string | null;
  sessionId?: string | null;
  action: AuditAction;
  resource: string;
  resourceId?: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  details?: Record<string, any> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  outcome?: LogOutcome;
  severity?: LogSeverity;
  /**
   * Espai (municipal o parlamentari) de l'event. Si no s'indica, es pren de details.espaiId.
   * Es desa a la columna AuditLog.espaiId (filtre per espai); no és un camp signat.
   */
  espaiId?: string | null;
}

/** Espai municipal d'un event: el paràmetre explícit o, si no, details.espaiId. */
export function resolveAuditEspaiId(params: Pick<AuditLogParams, "espaiId" | "details">): string | null {
  if (typeof params.espaiId === "string" && params.espaiId) return params.espaiId.slice(0, 64);
  const fromDetails = params.details?.espaiId;
  return typeof fromDetails === "string" && fromDetails ? fromDetails.slice(0, 64) : null;
}

// ─── Sanitització de camps PII als details ──────────────────────────────────
// SEC-006: Evitar emmagatzemar dades personals en text pla als logs d'auditoria.
// Els camps de details que puguin contenir PII es redacten automàticament.

const PII_FIELDS = new Set([
  "password", "passwordhash", "token", "secret", "apikey",
  "email", "politic", "intervinent", "name", "nom", "phone",
  // Dia D: documents d'identitat i telèfons d'interventors
  "dni", "telefon",
]);

/** Claus que porten llistes de NOMS de camps (p. ex. `camps: Object.keys(parsed.data)`). */
const FIELD_LIST_KEYS = new Set(["camps", "campsCanviats"]);

export function sanitizeDetails(details: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  if (!details) return null;
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details)) {
    if (PII_FIELDS.has(key.toLowerCase())) {
      sanitized[key] = "[REDACTED]";
    } else if (FIELD_LIST_KEYS.has(key) && Array.isArray(value) && value.every((v) => typeof v === "string")) {
      // Noms de camps canviats (no són dades personals): es conserven com a text
      sanitized[key] = value.join(",").slice(0, 500);
    } else if (Array.isArray(value)) {
      sanitized[key] = value.length; // Només la longitud, no el contingut
    } else if (value && typeof value === "object") {
      sanitized[key] = sanitizeDetails(value as Record<string, unknown>);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

// ─── Cadena de signatures ─────────────────────────────────────────────────────
// A.8.15 exigeix protegir els registres contra alteració. Cada entrada es signa
// amb HMAC-SHA256 incloent-hi la signatura de l'anterior, de manera que
// modificar o esborrar una entrada trenca la cadena de forma detectable.

let lastSignature: string | null = null;
let lastSignatureLoaded = false;

async function getPreviousSignature(): Promise<string | undefined> {
  if (lastSignature) return lastSignature;
  if (lastSignatureLoaded) return undefined;
  lastSignatureLoaded = true;
  try {
    const last = await prisma.auditLog.findFirst({
      where: { signature: { not: null } },
      orderBy: { timestamp: "desc" },
      select: { signature: true },
    });
    lastSignature = last?.signature ?? null;
    return lastSignature ?? undefined;
  } catch {
    return undefined;
  }
}

// ─── Funció principal ─────────────────────────────────────────────────────────

/**
 * Escriu una entrada al registre d'auditoria.
 * No llança mai excepcions: els errors s'enregistren a la consola i es descarten.
 */
export async function audit(params: AuditLogParams): Promise<void> {
  try {
    const outcome = params.outcome ?? "SUCCESS";
    const severity = params.severity ?? "INFO";
    const timestamp = new Date();

    // Impersonació (MASTER): tota acció feta mentre es veu Clio com un altre
    // usuari porta l'id del MASTER real als detalls (vegeu lib/impersonacio-context.ts)
    let details = params.details ?? null;
    const imp = await contextImpersonacio();
    if (imp && imp.impersonatorId !== params.userId && !(details && "impersonatorId" in details)) {
      details = { ...(details ?? {}), impersonatorId: imp.impersonatorId, impersonat: true };
    }

    const created = await prisma.auditLog.create({
      data: {
        timestamp,
        userId: params.userId ?? null,
        userEmail: params.userEmail ?? null,
        sessionId: params.sessionId ?? null,
        action: params.action,
        resource: params.resource,
        resourceId: params.resourceId ?? null,
        details: details
          ? (sanitizeDetails(details) as import("@prisma/client").Prisma.InputJsonValue)
          : undefined,
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null,
        outcome,
        severity,
        espaiId: resolveAuditEspaiId({ espaiId: params.espaiId, details }),
      },
      select: { id: true },
    });

    // Signatura encadenada — si ENCRYPTION_KEY no està configurada, es continua
    // sense signar (el registre segueix sent vàlid, però sense tamper-evidence).
    try {
      const previousSignature = await getPreviousSignature();
      const signature = generateLogSignature({
        id: created.id,
        timestamp,
        userId: params.userId ?? undefined,
        action: params.action,
        resource: params.resource,
        resourceId: params.resourceId ?? undefined,
        outcome,
        severity,
        previousSignature,
      });
      await prisma.auditLog.update({
        where: { id: created.id },
        data: { signature, previousSignature: previousSignature ?? null },
      });
      lastSignature = signature;
    } catch {
      // Sense clau d'integritat configurada: no bloquegem l'auditoria
    }
  } catch (err) {
    console.error("[audit] Error escrivint al registre d'auditoria:", err);
  }
}

// ─── Helpers per extreure metadades de les peticions ─────────────────────────

/**
 * Extreu l'adreça IP real del client tenint en compte proxies i load balancers.
 * Conforme a RFC 7239 (Forwarded) i la capçalera X-Forwarded-For.
 */
export function getClientIp(req: NextRequest): string | null {
  return (
    req.headers.get("x-real-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    null
  );
}

/**
 * Extreu el User-Agent del client, truncat a 512 caràcters.
 */
export function getUserAgent(req: NextRequest): string | null {
  const ua = req.headers.get("user-agent");
  return ua ? ua.slice(0, 512) : null;
}
