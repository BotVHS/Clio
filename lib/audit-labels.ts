/**
 * Etiquetes llegibles (en català) del registre d'auditoria. Part pura: s'usa
 * tant al visor global (/logs) com a l'auditoria de cada espai municipal
 * (Configuració → Auditoria), i a l'exportació CSV.
 *
 * - AUDIT_ACTION_LABELS: etiqueta explícita de les accions més habituals i de
 *   totes les dels espais municipals (validat a __tests__/municipi-audit.test.ts).
 * - auditActionLabel(): l'explícita o, si no n'hi ha, una de composta a partir
 *   del codi (RECURS_VERB), perquè cap acció nova quedi sense text.
 * - Categories: agrupen les accions per prefix (filtre «Categoria»).
 */

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  // Autenticació i seguretat
  AUTH_LOGIN: "Inici de sessió",
  AUTH_LOGOUT: "Tancament de sessió",
  AUTH_LOGIN_FAILED: "Inici de sessió fallit",
  AUTH_LOGIN_RATE_LIMITED: "Massa intents d'inici de sessió",
  TWO_FACTOR_LOGIN_SUCCESS: "Verificació en dos passos correcta",
  TWO_FACTOR_LOGIN_FAILED: "Verificació en dos passos fallida",
  PASSWORD_CHANGED: "Canvi de contrasenya",
  PASSWORD_POLICY_REJECTED: "Contrasenya rebutjada per la política",
  ACCOUNT_LOCKED: "Compte bloquejat",
  ACCOUNT_UNLOCKED: "Compte desbloquejat",
  PRIVILEGE_ESCALATION_BLOCKED: "Escalada de privilegis bloquejada",
  PERMISSION_DENIED: "Permís denegat",
  MODULE_ACCESS_DENIED: "Accés a mòdul denegat",
  AUDIT_LOGS_VIEW: "Consulta del registre d'auditoria",
  AUDIT_INTEGRITY_CHECK: "Verificació d'integritat del registre",
  AUDIT_TAMPERING_DETECTED: "Manipulació del registre detectada",
  AUDIT_RETENTION_CLEANUP: "Neteja per retenció del registre",
  DATA_EXPORT: "Exportació de dades",
  MCP_TOOL_CALL: "Eina MCP (IA externa)",
  MCP_AUTH_FAILED: "Autenticació MCP fallida",
  MCP_APIKEY_UPDATE: "Clau MCP: permisos modificats",
  MCP_OAUTH_GRANT_UPDATE: "Accés OAuth MCP: permisos modificats",
  EMBEDDINGS_GENERATE: "Generació d'embeddings",
  // MASTER: impersonació
  MASTER_IMPERSONACIO_INICI: "Inici d'impersonació (MASTER)",
  MASTER_IMPERSONACIO_FI: "Fi d'impersonació (MASTER)",
  // Territori (catàleg de municipis, no espais)
  MUNICIPI_CREATE: "Alta de municipi (territori)",
  MUNICIPI_UPDATE: "Modificació de municipi (territori)",
  MUNICIPI_DELETE: "Eliminació de municipi (territori)",

  // Espai municipal: accés i gestió
  MUNICIPI_ACCESS_DENIED: "Accés denegat a l'espai",
  ESPAI_MUNICIPAL_CREATE: "Creació de l'espai",
  ESPAI_MUNICIPAL_UPDATE: "Modificació de l'espai",
  ESPAI_MUNICIPAL_DELETE: "Eliminació de l'espai",
  MUNICIPI_USUARI_CREATE: "Alta d'usuari exclusiu",
  MUNICIPI_USUARI_PASSWORD_RESET: "Restabliment de contrasenya d'usuari",
  MUNICIPI_USUARI_REACTIVAT: "Reactivació d'usuari",
  MUNICIPI_MEMBRE_ADD: "Membre afegit",
  MUNICIPI_MEMBRE_UPDATE: "Canvi de rol d'un membre",
  MUNICIPI_MEMBRE_REMOVE: "Membre retirat",
  MUNICIPI_ROL_CREATE: "Creació de rol",
  MUNICIPI_ROL_UPDATE: "Canvi de rol o permisos",
  MUNICIPI_ROL_DELETE: "Eliminació de rol",
  MUNICIPI_CONFIG_IA_UPDATE: "Canvi del model d'IA",
  MUNICIPI_ATLES_VINCLE: "Vinculació de l'espai amb un municipi de l'Atles",
  MUNICIPI_ATLES_DESVINCLE: "Desvinculació de l'espai i l'Atles",
  MUNICIPI_AUDITORIA_VIEW: "Consulta de l'auditoria",
  MUNICIPI_AUDITORIA_EXPORT: "Exportació de l'auditoria (CSV)",
  MUNICIPI_CERCA: "Cerca universal",

  // Espai parlamentari (mòdul Parlament)
  PARLAMENT_ACCESS_DENIED: "Accés denegat a l'espai",
  ESPAI_PARLAMENTARI_CREATE: "Creació de l'espai",
  ESPAI_PARLAMENTARI_DELETE: "Eliminació de l'espai",
  PARLAMENT_MEMBRE_ADD: "Membre afegit",
  PARLAMENT_MEMBRE_UPDATE: "Canvi de rol o càrrec d'un membre",
  PARLAMENT_MEMBRE_REMOVE: "Membre retirat",
  PARLAMENT_ROL_CREATE: "Creació de rol",
  PARLAMENT_ROL_UPDATE: "Canvi de rol o permisos",
  PARLAMENT_ROL_DELETE: "Eliminació de rol",
  PARLAMENT_CONFIG_UPDATE: "Canvi de la configuració de l'espai",
  PARLAMENT_CONFIG_IA_UPDATE: "Canvi del model d'IA",
  PARLAMENT_AUDITORIA_VIEW: "Consulta de l'auditoria",
  PARLAMENT_AUDITORIA_EXPORT: "Exportació de l'auditoria (CSV)",
  PARLAMENT_SPRINT_CREATE: "Creació de sprint",
  PARLAMENT_SPRINT_UPDATE: "Modificació de sprint",
  PARLAMENT_SPRINT_INICIAR: "Inici de sprint",
  PARLAMENT_SPRINT_TANCAR: "Tancament de sprint",
  PARLAMENT_SPRINT_DELETE: "Eliminació de sprint",
  PARLAMENT_COLUMNES_UPDATE: "Canvi de columnes del tauler",
  PARLAMENT_TASCA_CREATE: "Creació de targeta",
  PARLAMENT_TASCA_UPDATE: "Modificació de targeta",
  PARLAMENT_TASCA_DELETE: "Eliminació de targeta",
  PARLAMENT_TASCA_DUPLICATE: "Duplicació de targeta",
  PARLAMENT_TASCA_LOT: "Canvi en lot de targetes",
  PARLAMENT_TASCA_COMENTARI_CREATE: "Comentari a una targeta",
  PARLAMENT_COMENTARI_MODERAT: "Comentari eliminat per moderació",
  PARLAMENT_SUBTASCA_CREATE: "Creació de subtasca",
  PARLAMENT_SUBTASCA_UPDATE: "Modificació de subtasca",
  PARLAMENT_SUBTASCA_DELETE: "Eliminació de subtasca",
  PARLAMENT_SUBTASCA_CONVERTIR: "Subtasca convertida en targeta",
  PARLAMENT_COMPOSICIO_IMPORT: "Importació de la composició del Parlament",
  PARLAMENT_COMPOSICIO_UPDATE: "Canvi d'un grup o diputat de la composició",
  PARLAMENT_COMPOSICIO_DELETE: "Eliminació de la composició del Parlament",
  PARLAMENT_SYNC_RUN: "Sincronització amb parlament.cat llançada",
  PARLAMENT_SYNC_HISTORIC: "Recàrrega de l'històric de parlament.cat llançada",
  PARLAMENT_SYNC_CARREGA: "Càrrega completa de parlament.cat llançada",
  PARLAMENT_SYNC_CARREGA_ATURA: "Càrrega completa de parlament.cat aturada",
  PARLAMENT_SYNC_CANCEL: "Sincronització cancel·lada",
  PARLAMENT_SYNC_CONFIG_UPDATE: "Canvi de la configuració de sincronització",
  PARLAMENT_INICIATIVA_SEGUIR: "Seguiment d'una iniciativa (activat o desactivat)",
  PARLAMENT_INICIATIVA_UPDATE: "Notes d'una iniciativa modificades",
  PARLAMENT_INICIATIVA_REFRESH: "Iniciativa actualitzada des de parlament.cat",
  PARLAMENT_MEMBRE_SUSPES: "Membre suspès",
  PARLAMENT_MEMBRE_REACTIVAT: "Membre reactivat",
  PARLAMENT_MEMBRE_OVERRIDE_CREATE: "Excepció de permisos concedida a un membre",
  PARLAMENT_MEMBRE_OVERRIDE_UPDATE: "Excepció de permisos modificada",
  PARLAMENT_MEMBRE_OVERRIDE_DELETE: "Excepció de permisos eliminada",
  PARLAMENT_ROL_MATRIU_EXPORT: "Exportació de la matriu de permisos",
  PARLAMENT_PERMISOS_VIEW: "Consulta dels permisos efectius d'un membre",
  PARLAMENT_PERMISOS_SIMULAR: "Previsualització «veure com» d'un rol o membre",
  PARLAMENT_CERCA_INDEX_RUN: "Generació de l'índex de cerca (embeddings) llançada",
  PARLAMENT_CERCA_INDEX_CANCEL: "Generació de l'índex de cerca cancel·lada",
  PARLAMENT_CERCA_DESADA_CREATE: "Cerca desada",
  PARLAMENT_CERCA_DESADA_DELETE: "Cerca desada eliminada",
  PARLAMENT_TRANSCRIPCIO_IA_RUN: "Transcripció amb IA de vídeos llançada",
  PARLAMENT_TRANSCRIPCIO_IA_PARLANT: "Parlant de la transcripció amb IA corregit",
  PARLAMENT_TRANSCRIPCIO_IA_CAMPANYA: "Campanya de transcripció amb IA (plens o comissions) engegada, pausada o cancel·lada",
  PARLAMENT_TRANSCRIPCIO_IA_REVISIO: "Correcció i identificació de parlants amb Qwen llançada",
  PARLAMENT_TRANSCRIPCIO_IA_REVISIO_APLICA: "Revisió amb Qwen de la transcripció aplicada o descartada",
  PARLAMENT_TRANSCRIPCIO_IA_VERSIO: "Versió de la transcripció amb IA restaurada",
  PARLAMENT_ANALISI_IA_RUN: "Anàlisi IA de sessions llançada (una sessió, en bloc, transversal o seguiment)",
  PARLAMENT_ANALISI_IA_CANCEL: "Anàlisi IA de sessions cancel·lada",
  PARLAMENT_ANALISI_IA_CONFIG: "Configuració de l'anàlisi IA automàtica canviada",
  PARLAMENT_ANALISI_IA_ACCEPT: "Proposta d'anàlisi IA acceptada",
  PARLAMENT_ANALISI_IA_REJECT: "Proposta d'anàlisi IA rebutjada",
  PARLAMENT_ANALISI_IA_EDIT: "Proposta d'anàlisi IA editada",
  PARLAMENT_COMPROMIS_UPDATE: "Compromís del Govern actualitzat",
  PARLAMENT_DADES_BRUTES_VIEW: "Consulta de les dades brutes de parlament.cat",
  PARLAMENT_DADES_BRUTES_DOWNLOAD: "Descàrrega d'un element de les dades brutes",

  // Decrets
  MUNICIPI_DECRET_IMPORT: "Importació de decrets",
  MUNICIPI_DECRET_VIEW: "Consulta d'un decret",
  MUNICIPI_DECRET_DELETE: "Eliminació d'un decret",
  MUNICIPI_DECRET_BULK_DELETE: "Eliminació massiva de decrets",
  MUNICIPI_DECRET_PROCESS_AI: "Processament IA de decrets",
  MUNICIPI_DECRET_ANALISI: "Anàlisi política d'un decret",

  // Plens, grups i regidors
  MUNICIPI_PLE_CREATE: "Alta de ple",
  MUNICIPI_PLE_UPDATE: "Modificació d'un ple",
  MUNICIPI_PLE_DELETE: "Eliminació d'un ple",
  MUNICIPI_PLE_ACCIO: "Acció sobre el processament d'un ple",

  // Altaveu (projectes, marques i plantilles)
  ALTAVEU_PROJECTE_CREATE: "Altaveu: projecte creat",
  ALTAVEU_PROJECTE_UPDATE: "Altaveu: projecte modificat",
  ALTAVEU_PROJECTE_DELETE: "Altaveu: projecte eliminat",
  ALTAVEU_PROJECTE_DUPLICATE: "Altaveu: projecte duplicat",
  ALTAVEU_PROJECTE_ARCHIVE: "Altaveu: projecte arxivat",
  ALTAVEU_PROJECTE_RESTORE: "Altaveu: projecte restaurat",
  ALTAVEU_PROJECTE_SUBTITOLS: "Altaveu: subtítols regenerats",
  ALTAVEU_PROJECTE_TRANSFER: "Altaveu: projecte transferit",
  ALTAVEU_PROJECTE_MEMBRES_UPDATE: "Altaveu: projecte compartit",
  ALTAVEU_MARCA_CREATE: "Altaveu: marca creada",
  ALTAVEU_MARCA_UPDATE: "Altaveu: marca modificada",
  ALTAVEU_MARCA_DELETE: "Altaveu: marca eliminada",
  ALTAVEU_PLANTILLA_CREATE: "Altaveu: plantilla creada",
  ALTAVEU_PLANTILLA_UPDATE: "Altaveu: plantilla modificada",
  ALTAVEU_PLANTILLA_DELETE: "Altaveu: plantilla eliminada",
  ALTAVEU_RECURS_CREATE: "Altaveu: mitjà afegit",
  ALTAVEU_RECURS_UPDATE: "Altaveu: mitjà modificat",
  ALTAVEU_RECURS_DELETE: "Altaveu: mitjà eliminat",
  ALTAVEU_RECURS_ACCIO: "Altaveu: acció sobre un mitjà",
  ALTAVEU_EXPORT_CREATE: "Altaveu: exportació demanada",
  ALTAVEU_EXPORT_PREVIEW: "Altaveu: previsualització renderitzada",
  ALTAVEU_EXPORT_CANCEL: "Altaveu: exportació cancel·lada",
  ALTAVEU_EXPORT_RETRY: "Altaveu: exportació reintentada",
  ALTAVEU_EXPORT_DELETE: "Altaveu: exportació eliminada",
  ALTAVEU_EXPORT_DOWNLOAD: "Altaveu: descàrrega d'una exportació",
  // Altaveu v3 · col·laboració i control (P7)
  ALTAVEU_COMENTARI_CREATE: "Altaveu: comentari afegit",
  ALTAVEU_COMENTARI_UPDATE: "Altaveu: comentari modificat o resolt",
  ALTAVEU_COMENTARI_DELETE: "Altaveu: comentari eliminat",
  ALTAVEU_COMENTARI_EXTERN: "Altaveu: comentari d'un revisor extern",
  ALTAVEU_APROVACIO: "Altaveu: canvi d'estat d'aprovació",
  ALTAVEU_CONFIGURACIO_UPDATE: "Altaveu: configuració d'aprovació modificada",
  ALTAVEU_ENLLAC_REVISIO_CREATE: "Altaveu: enllaç de revisió creat",
  ALTAVEU_ENLLAC_REVISIO_REVOKE: "Altaveu: enllaç de revisió revocat",
  ALTAVEU_ENLLAC_REVISIO_ACCES: "Altaveu: accés a un enllaç de revisió",
  ALTAVEU_BLOQUEIG_PREN: "Altaveu: control d'edició pres a una altra persona",
  ALTAVEU_PUBLICACIO_CREATE: "Altaveu: publicació planificada",
  ALTAVEU_PUBLICACIO_UPDATE: "Altaveu: publicació modificada",
  ALTAVEU_PUBLICACIO_DELETE: "Altaveu: publicació eliminada",
  ALTAVEU_MANIFEST_DOWNLOAD: "Altaveu: descàrrega del manifest de procedència",
  ALTAVEU_EXPORT_BLOQUEJADA: "Altaveu: exportació rebutjada per manca d'aprovació",
  ALTAVEU_ACTIU_CREATE: "Altaveu: actiu pujat (LUT, font, Lottie o predefinit)",
  ALTAVEU_ACTIU_UPDATE: "Altaveu: actiu modificat",
  ALTAVEU_ACTIU_DELETE: "Altaveu: actiu eliminat",
  ALTAVEU_MCP_PROJECTE_CREATE: "Altaveu (MCP): projecte creat",
  ALTAVEU_MCP_EDICIO: "Altaveu (MCP): edició modificada",
  ALTAVEU_MCP_RECURS_CREATE: "Altaveu (MCP): mitjà afegit",
  ALTAVEU_MCP_EXPORT: "Altaveu (MCP): exportació demanada",
  ALTAVEU_MCP_PROPOSTA: "Altaveu (MCP): proposta de vídeo creada",
  ALTAVEU_PROPOSTA_ACCEPT: "Altaveu: proposta de vídeo acceptada",
  ALTAVEU_PROPOSTA_DISCARD: "Altaveu: proposta de vídeo descartada",
  MUNICIPI_PLE_DOCUMENT_UPLOAD: "Document adjuntat a un ple",
  MUNICIPI_PLE_DOCUMENT_UPDATE: "Document d'un ple modificat",
  MUNICIPI_PLE_DOCUMENT_DELETE: "Document d'un ple eliminat",
  MUNICIPI_PLE_DOCUMENT_DOWNLOAD: "Descàrrega d'un document d'un ple",
  MUNICIPI_PLE_INFORME_PDF: "Informe PDF d'un ple",
  MUNICIPI_PLE_INDEX_ENQUEUE: "Indexació de la cerca dels plens",
  MUNICIPI_PLE_CERCA: "Cerca als plens",
  MUNICIPI_ANALISI_ACCEPT: "Anàlisi IA acceptada",
  MUNICIPI_ANALISI_REJECT: "Anàlisi IA rebutjada",
  MUNICIPI_COMPROMIS_UPDATE: "Seguiment d'un compromís",
  MUNICIPI_GRUP_CREATE: "Alta de grup municipal",
  MUNICIPI_GRUP_UPDATE: "Modificació d'un grup municipal",
  MUNICIPI_GRUP_DELETE: "Eliminació d'un grup municipal",
  MUNICIPI_REGIDOR_CREATE: "Alta de regidor/a",
  MUNICIPI_REGIDOR_UPDATE: "Modificació d'un regidor/a",
  MUNICIPI_REGIDOR_DELETE: "Eliminació d'un regidor/a",
  MUNICIPI_REGIDOR_RELLEU: "Relleu d'un regidor/a",
  MUNICIPI_REGIDOR_CANVI_GRUP: "Canvi de grup d'un regidor/a",
  MUNICIPI_REGIDOR_REATRIBUIR: "Reatribució d'intervencions",
  MUNICIPI_REGIDOR_DOCUMENT_UPLOAD: "Document adjuntat a una fitxa",
  MUNICIPI_REGIDOR_DOCUMENT_DELETE: "Document d'una fitxa eliminat",
  MUNICIPI_REGIDOR_DOCUMENT_DOWNLOAD: "Descàrrega d'un document d'una fitxa",
  MUNICIPI_REGIDOR_FITXA_VIEW: "Consulta de la fitxa d'un regidor/a",
  MUNICIPI_REGIDOR_PERFIL_VIEW: "Consulta del perfil de personalitat",
  MUNICIPI_REGIDOR_PERFIL_IA: "Anàlisi de personalitat (IA)",
  MUNICIPI_REGIDOR_INFORME_PDF: "Informe PDF d'un regidor/a",

  // Junta de Govern
  MUNICIPI_JUNTA_IMPORT: "Importació d'actes de la Junta",
  MUNICIPI_JUNTA_DELETE: "Eliminació d'una acta de la Junta",
  MUNICIPI_JUNTA_ANALISI_ENQUEUE: "Anàlisi IA d'una acta encuada",
  MUNICIPI_JUNTA_FITXER_DOWNLOAD: "Descàrrega d'una acta de la Junta",
  MUNICIPI_JUNTA_CERCA: "Cerca als acords de la Junta",

  // Preparació del ple
  MUNICIPI_PREPARACIO_CREATE: "Nova preparació del ple",
  MUNICIPI_PREPARACIO_UPDATE: "Modificació d'una preparació",
  MUNICIPI_PREPARACIO_DELETE: "Eliminació d'una preparació",
  MUNICIPI_PREPARACIO_AUTOSELECCIO: "Selecció automàtica de decrets i juntes",
  MUNICIPI_PREPARACIO_DOCUMENT_UPLOAD: "Document adjuntat a una preparació",
  MUNICIPI_PREPARACIO_DOCUMENT_UPDATE: "Document d'una preparació modificat",
  MUNICIPI_PREPARACIO_DOCUMENT_DELETE: "Document d'una preparació eliminat",
  MUNICIPI_PREPARACIO_DOCUMENT_DOWNLOAD: "Descàrrega d'un document d'una preparació",
  MUNICIPI_PREPARACIO_DOSSIER_VIEW: "Consulta del dossier de la IA",
  MUNICIPI_PREPARACIO_INFORME: "Informe IA de la preparació",
  MUNICIPI_PREPARACIO_INFORME_PDF: "Informe PDF de la preparació",
  MUNICIPI_PREPARACIO_CONCLUSIONS: "Conclusions IA del ple",
  MUNICIPI_PREPARACIO_CONCLUSIONS_UPDATE: "Modificació de les conclusions del ple",
  MUNICIPI_PREPARACIO_CONCLUSIONS_PDF: "PDF de les conclusions del ple",
  MUNICIPI_PREPARACIO_CONCLUSIONS_DOSSIER_VIEW: "Consulta del dossier de conclusions",
  MUNICIPI_PREPARACIO_XAT: "Pregunta al xat de la preparació",
  MUNICIPI_PREPARACIO_XAT_DELETE: "Xat de la preparació esborrat",

  // Base de Coneixement i preparador de mocions
  MUNICIPI_CONEIXEMENT_TEXT_CREATE: "Text afegit a la Base de Coneixement",
  MUNICIPI_CONEIXEMENT_TEXT_UPDATE: "Text de la Base de Coneixement modificat",
  MUNICIPI_CONEIXEMENT_TEXT_DELETE: "Text de la Base de Coneixement eliminat",
  MUNICIPI_CONEIXEMENT_TEXT_DOWNLOAD: "Descàrrega d'un text de la Base de Coneixement",
  MUNICIPI_CONEIXEMENT_MOCIO_CREATE: "Moció afegida a l'arxiu",
  MUNICIPI_CONEIXEMENT_MOCIO_UPDATE: "Moció de l'arxiu modificada",
  MUNICIPI_CONEIXEMENT_MOCIO_DELETE: "Moció de l'arxiu eliminada",
  MUNICIPI_CONEIXEMENT_MOCIO_DOWNLOAD: "Descàrrega d'una moció de l'arxiu",
  MUNICIPI_CONEIXEMENT_MOCIO_EXTRACT: "Extracció de metadades d'una moció amb IA",
  MUNICIPI_MOCIO_CREATE: "Nova moció en preparació",
  MUNICIPI_MOCIO_UPDATE: "Moció en preparació modificada",
  MUNICIPI_MOCIO_DELETE: "Moció en preparació eliminada",
  MUNICIPI_MOCIO_DUPLICATE: "Moció en preparació duplicada",
  MUNICIPI_MOCIO_IA: "Operació d'IA sobre una moció",
  MUNICIPI_MOCIO_RESTORE: "Versió d'una moció restaurada",
  MUNICIPI_MOCIO_EXPORT: "Exportació d'una moció",
  MUNICIPI_MOCIO_ARCHIVE: "Moció passada a l'arxiu",
  MUNICIPI_MOCIO_ADJUNT_UPLOAD: "Context adjuntat a una moció",
  MUNICIPI_MOCIO_ADJUNT_DELETE: "Context d'una moció eliminat",
  MUNICIPI_MOCIO_ADJUNT_DOWNLOAD: "Descàrrega d'un adjunt d'una moció",
  MUNICIPI_MOCIO_DOSSIER_VIEW: "Consulta del dossier IA d'una moció",
  MUNICIPI_MOCIO_CONFIG_UPDATE: "Configuració de les mocions modificada",

  // Programa electoral
  MUNICIPI_PROGRAMA_CREATE: "Nou programa electoral",
  MUNICIPI_PROGRAMA_UPDATE: "Modificació del programa electoral",
  MUNICIPI_PROGRAMA_DELETE: "Eliminació d'un programa electoral",
  MUNICIPI_PROGRAMA_ESTAT_CHANGE: "Canvi d'estat del programa",
  MUNICIPI_PROGRAMA_EIX_CHANGE: "Canvi en els eixos del programa",
  MUNICIPI_PROGRAMA_PUNT_CREATE: "Nou punt del programa",
  MUNICIPI_PROGRAMA_PUNT_UPDATE: "Modificació d'un punt del programa",
  MUNICIPI_PROGRAMA_PUNT_DELETE: "Eliminació d'un punt del programa",
  MUNICIPI_PROGRAMA_PUNT_ESTAT_CHANGE: "Canvi d'estat d'un punt (revisió / aprovació)",
  MUNICIPI_PROGRAMA_ELEMENT_CREATE: "Nou element en un punt del programa",
  MUNICIPI_PROGRAMA_ELEMENT_UPDATE: "Modificació d'un element del programa",
  MUNICIPI_PROGRAMA_ELEMENT_DELETE: "Eliminació d'un element del programa",
  MUNICIPI_PROGRAMA_FITXER_UPLOAD: "Document adjuntat al programa",
  MUNICIPI_PROGRAMA_FITXER_DOWNLOAD: "Descàrrega d'un document del programa",
  MUNICIPI_PROGRAMA_TEXT_DEFINITIU_SAVE: "Text definitiu d'un punt desat",
  MUNICIPI_PROGRAMA_VERSIO_RESTORE: "Versió del text definitiu restaurada",
  MUNICIPI_PROGRAMA_COMENTARI_CREATE: "Comentari en un punt del programa",
  MUNICIPI_PROGRAMA_COMENTARI_UPDATE: "Comentari del programa modificat",
  MUNICIPI_PROGRAMA_COMENTARI_DELETE: "Comentari del programa eliminat",
  MUNICIPI_PROGRAMA_IA_GENERATE: "Assistent IA del programa",
  MUNICIPI_PROGRAMA_EXPORT: "Exportació d'un document del programa",

  // Tauler
  MUNICIPI_SPRINT_CREATE: "Nou sprint",
  MUNICIPI_SPRINT_UPDATE: "Modificació d'un sprint",
  MUNICIPI_SPRINT_INICIAR: "Sprint iniciat",
  MUNICIPI_SPRINT_TANCAR: "Sprint tancat",
  MUNICIPI_SPRINT_DELETE: "Eliminació d'un sprint",
  MUNICIPI_TASCA_CREATE: "Nova targeta",
  MUNICIPI_TASCA_UPDATE: "Modificació d'una targeta",
  MUNICIPI_TASCA_DUPLICATE: "Targeta duplicada",
  MUNICIPI_TASCA_DELETE: "Eliminació d'una targeta",
  MUNICIPI_TASCA_LOT: "Canvi en lot de targetes",
  MUNICIPI_TASCA_COMENTARI_CREATE: "Comentari en una targeta",
  MUNICIPI_COMENTARI_MODERAT: "Comentari moderat",
  MUNICIPI_SUBTASCA_CREATE: "Nova subtasca",
  MUNICIPI_SUBTASCA_UPDATE: "Modificació d'una subtasca",
  MUNICIPI_SUBTASCA_DELETE: "Eliminació d'una subtasca",
  MUNICIPI_SUBTASCA_CONVERTIR: "Subtasca convertida en targeta",
  MUNICIPI_COLUMNES_UPDATE: "Columnes del tauler modificades",

  // Dia D
  DIAD_ELECCIO_CREATE: "Dia D · elecció creada",
  DIAD_ELECCIO_UPDATE: "Dia D · configuració de l'elecció modificada",
  DIAD_ELECCIO_ESTAT_CHANGE: "Dia D · canvi d'estat de l'elecció",
  DIAD_ELECCIO_IA_EXTERNA_CHANGE: "Dia D · canvi de l'ús d'IA externa per a les actes",
  DIAD_CANDIDATURA_CREATE: "Dia D · candidatura afegida",
  DIAD_CANDIDATURA_UPDATE: "Dia D · candidatura modificada",
  DIAD_CANDIDATURA_DELETE: "Dia D · candidatura eliminada",
  DIAD_COLEGI_CREATE: "Dia D · col·legi afegit",
  DIAD_COLEGI_UPDATE: "Dia D · col·legi modificat",
  DIAD_COLEGI_DELETE: "Dia D · col·legi eliminat",
  DIAD_MESA_CREATE: "Dia D · mesa afegida",
  DIAD_MESA_UPDATE: "Dia D · mesa modificada",
  DIAD_MESA_DELETE: "Dia D · mesa eliminada",
  DIAD_IMPORT_MESES: "Dia D · importació de col·legis i meses",
  DIAD_IMPORT_PERSONES: "Dia D · importació de persones",
  DIAD_IMPORT_RESULTATS: "Dia D · importació de resultats",
  DIAD_PERSONA_CREATE: "Dia D · alta d'interventor/apoderat",
  DIAD_PERSONA_UPDATE: "Dia D · fitxa de persona modificada",
  DIAD_PERSONA_DELETE: "Dia D · persona eliminada",
  DIAD_PERSONA_DADES_VIEW: "Dia D · consulta de DNI i telèfon",
  DIAD_ASSIGNACIO_CREATE: "Dia D · assignació a mesa",
  DIAD_ASSIGNACIO_UPDATE: "Dia D · assignació modificada",
  DIAD_ASSIGNACIO_DELETE: "Dia D · assignació eliminada",
  DIAD_TERMINI_FORCAT: "Dia D · nomenament fora del termini legal (forçat)",
  DIAD_COORDINACIO_CREATE: "Dia D · coordinador afegit a un àmbit",
  DIAD_COORDINACIO_UPDATE: "Dia D · coordinació modificada",
  DIAD_COORDINACIO_DELETE: "Dia D · coordinació eliminada",
  DIAD_ACCES_GENERAT: "Dia D · accessos de camp generats (enllaç i PIN)",
  DIAD_ACCES_REVOCAT: "Dia D · accessos de camp revocats",
  DIAD_ACCES_FALLIT: "Dia D · PIN incorrecte",
  DIAD_ACCES_BLOQUEJAT: "Dia D · accés bloquejat per intents fallits",
  DIAD_SESSIO_INICI: "Dia D · inici de sessió de camp",
  DIAD_SESSIO_FI: "Dia D · fi de sessió de camp",
  DIAD_CHECKIN: "Dia D · check-in a la mesa",
  DIAD_CHECKLIST_UPDATE: "Dia D · checklist actualitzada",
  DIAD_PARTICIPACIO: "Dia D · participació horària enviada",
  DIAD_INCIDENCIA_CREATE: "Dia D · incidència registrada",
  DIAD_INCIDENCIA_UPDATE: "Dia D · incidència actualitzada",
  DIAD_INCIDENCIA_FOTO_UPLOAD: "Dia D · foto d'incidència pujada",
  DIAD_SOLLICITUD_CREATE: "Dia D · sol·licitud d'ajuda",
  DIAD_SOLLICITUD_UPDATE: "Dia D · sol·licitud actualitzada",
  DIAD_SOLLICITUD_CANCEL: "Dia D · sol·licitud cancel·lada",
  DIAD_TRIATGE: "Dia D · acció de triatge de la coordinació",
  DIAD_ESCALAT: "Dia D · escalada automàtica",
  DIAD_FIL_MISSATGE: "Dia D · missatge en un fil",
  DIAD_MISSATGE_DIFUSIO: "Dia D · avís enviat als interventors",
  DIAD_ALERTA_ACK: "Dia D · alerta del war room revisada",
  DIAD_ACTA_UPLOAD: "Dia D · acta d'escrutini pujada",
  DIAD_ACTA_IA: "Dia D · lectura de l'acta amb IA",
  DIAD_ACTA_VALIDADA: "Dia D · revisió humana d'una acta",
  DIAD_ACTA_REPROCESSAR: "Dia D · nova lectura d'una acta",
  DIAD_RECOMPTE_UPDATE: "Dia D · recompte paral·lel desat",
  DIAD_MISSATGE_CURT: "Dia D · resultats per missatge curt",
  DIAD_FITXER_VIEW: "Dia D · consulta d'una foto d'acta o incidència",
  DIAD_EXPORT: "Dia D · exportació",
  DIAD_DOSSIER_PDF: "Dia D · dossier de reclamació en PDF",
  DIAD_SIMULACRE: "Dia D · simulacre d'escalada",
  DIAD_MOSTRA_PVT: "Dia D · mostra de meses per al recompte ràpid",
  DIAD_PURGA_DADES: "Dia D · purga de dades personals (RGPD)",
  // Atles d'implantació territorial
  ATLES_IMPLANTACIO_UPDATE: "Atles · implantació modificada (estat, prioritat, etiquetes)",
  ATLES_ORGAN_CREATE: "Atles · òrgan creat",
  ATLES_ORGAN_UPDATE: "Atles · òrgan modificat",
  ATLES_ORGAN_DELETE: "Atles · òrgan dissolt",
  ATLES_ORGANIGRAMA_GENERATE: "Atles · organigrama generat a partir d'un òrgan",
  INVESTIGACIO_CREATE: "Investigació creada",
  INVESTIGACIO_UPDATE: "Investigació modificada",
  INVESTIGACIO_DELETE: "Investigació eliminada",
  INVESTIGACIO_EXPORT: "Investigació exportada",
  INVESTIGACIO_RASTREIG: "Investigació · rastreig de datoscif iniciat",
  INVESTIGACIO_FUSIO: "Investigació · entitats fusionades",
  INVESTIGACIO_SEPARACIO: "Investigació · entitat separada d'una identitat",
  INVESTIGACIO_MARCA: "Investigació · entitats marcades",
  INVESTIGACIO_AFEGIR: "Investigació · entitats afegides",
  INVESTIGACIO_ENCREUAMENT: "Investigació · coincidències amb llistes marcades",
  INVESTIGACIO_ENRIQUIR: "Investigació · fitxa completa descarregada",
  INVESTIGACIO_LLISTA_IMPORT: "Investigació · llista de referència importada",
  INVESTIGACIO_LLISTA_DELETE: "Investigació · llista de referència eliminada",
  INVESTIGACIO_PONT_CONNECT: "Investigació · pont local connectat",
  ORGANIGRAMA_ATLES_CREATE: "Organigrama creat a partir de l'Atles",
  ORGANIGRAMA_ATLES_SYNC: "Organigrama sincronitzat amb l'Atles",
  ORGANIGRAMA_ATLES_DESVINCLE: "Organigrama desvinculat de l'Atles",
  ATLES_CARREC_CREATE: "Atles · càrrec assignat",
  ATLES_CARREC_UPDATE: "Atles · càrrec modificat",
  ATLES_CARREC_REMOVE: "Atles · cessament d'un càrrec",
  ATLES_PERSONA_CREATE: "Atles · persona creada",
  ATLES_PERSONA_UPDATE: "Atles · persona modificada",
  ATLES_PERSONA_DELETE: "Atles · persona anonimitzada (supressió)",
  ATLES_PERSONA_VIEW: "Atles · consulta de la fitxa d'una persona",
  ATLES_PERSONA_CONTACTE_VIEW: "Atles · consulta de les dades de contacte d'una persona",
  ATLES_PERSONES_LIST: "Atles · llistat de persones amb dades personals",
  ATLES_ELECCIO_CREATE: "Atles · elecció creada",
  ATLES_ELECCIO_UPDATE: "Atles · elecció modificada",
  ATLES_CANDIDATURA_CREATE: "Atles · candidatura creada",
  ATLES_CANDIDATURA_UPDATE: "Atles · candidatura modificada (estat, cap de llista)",
  ATLES_CANDIDATS_UPDATE: "Atles · llista de candidats modificada",
  ATLES_REGIDOR_CREATE: "Atles · càrrec electe afegit",
  ATLES_REGIDOR_UPDATE: "Atles · càrrec electe modificat",
  ATLES_REGIDOR_DELETE: "Atles · càrrec electe eliminat",
  ATLES_REGIDORS_SYNC: "Atles · sincronització de regidors amb els espais municipals",
  ATLES_OBJECTIU_CREATE: "Atles · objectiu creat",
  ATLES_OBJECTIU_UPDATE: "Atles · objectiu modificat",
  ATLES_OBJECTIU_DELETE: "Atles · objectiu eliminat",
  ATLES_ACTIVITAT_CREATE: "Atles · activitat registrada",
  ATLES_ACTIVITAT_UPDATE: "Atles · activitat modificada",
  ATLES_ACTIVITAT_DELETE: "Atles · activitat eliminada",
  ATLES_RECOMPTE_CREATE: "Atles · recompte agregat registrat",
  ATLES_ALERTA_GESTIO: "Atles · alerta assignada, ajornada o descartada",
  ATLES_ALERTES_NOTIFICA: "Atles · notificació d'alertes crítiques",
  ATLES_CATALEG_CREATE: "Atles · element de catàleg creat",
  ATLES_CATALEG_UPDATE: "Atles · element de catàleg modificat",
  ATLES_CATALEG_DELETE: "Atles · element de catàleg desactivat o eliminat",
  ATLES_ABAST_ASSIGN: "Atles · abast territorial assignat",
  ATLES_ABAST_REVOKE: "Atles · abast territorial retirat",
  ATLES_IMPORT: "Atles · importació de dades",
  ATLES_EXPORT: "Atles · exportació de dades",
  ATLES_INFORME_PDF: "Atles · informe PDF descarregat",
  ATLES_CONCILIACIO_APPLY: "Atles · conciliació de noms de municipi aplicada",
};

const VERB_LABELS: Record<string, string> = {
  CREATE: "Creació", UPDATE: "Modificació", DELETE: "Eliminació", VIEW: "Consulta", LIST: "Llistat",
  IMPORT: "Importació", EXPORT: "Exportació", DOWNLOAD: "Descàrrega", UPLOAD: "Pujada", SEARCH: "Cerca",
  ADD: "Alta", REMOVE: "Baixa", RESTORE: "Restauració", REVOKE: "Revocació", REVOKED: "Revocació",
  SYNC: "Sincronització", RUN: "Execució", FAILED: "Error", ENABLED: "Activació", DISABLED: "Desactivació",
  SEND: "Enviament", CONNECT: "Connexió", DISCONNECT: "Desconnexió", MOVE: "Moviment", RENAME: "Canvi de nom",
};

/** Etiqueta llegible d'una acció; mai buida. */
export function auditActionLabel(action: string): string {
  const explicita = AUDIT_ACTION_LABELS[action];
  if (explicita) return explicita;
  const parts = action.split("_").filter(Boolean);
  const verb = parts.length > 1 ? VERB_LABELS[parts[parts.length - 1]] : undefined;
  const subjecte = (verb ? parts.slice(0, -1) : parts).join(" ").toLowerCase();
  if (!subjecte) return action;
  return verb ? `${verb} · ${subjecte}` : subjecte.charAt(0).toUpperCase() + subjecte.slice(1);
}

// ─── Categories ───────────────────────────────────────────────────────────────

export interface AuditCategory {
  id: string;
  label: string;
  /** Prefixos (o codis exactes) de les accions de la categoria */
  prefixes: string[];
}

/** Categories de les accions d'un espai municipal (filtre de Configuració → Auditoria). */
export const MUNICIPI_AUDIT_CATEGORIES: AuditCategory[] = [
  { id: "acces", label: "Accés i denegacions", prefixes: ["MUNICIPI_ACCESS_DENIED", "PRIVILEGE_ESCALATION_BLOCKED", "PERMISSION_DENIED"] },
  { id: "usuaris", label: "Usuaris i membres", prefixes: ["MUNICIPI_MEMBRE_", "MUNICIPI_USUARI_", "PASSWORD_POLICY_REJECTED"] },
  { id: "rols", label: "Rols i permisos", prefixes: ["MUNICIPI_ROL_"] },
  { id: "configuracio", label: "Configuració de l'espai", prefixes: ["MUNICIPI_CONFIG_", "ESPAI_MUNICIPAL_"] },
  { id: "atles", label: "Organització (Atles)", prefixes: ["MUNICIPI_ATLES_", "ATLES_"] },
  { id: "decrets", label: "Decrets", prefixes: ["MUNICIPI_DECRET_", "EMBEDDINGS_GENERATE"] },
  { id: "plens", label: "Plens i anàlisis IA", prefixes: ["MUNICIPI_PLE_", "MUNICIPI_ANALISI_", "MUNICIPI_COMPROMIS_"] },
  { id: "altaveu", label: "Altaveu (vídeos per a xarxes)", prefixes: ["ALTAVEU_", "MUNICIPI_ALTAVEU_"] },
  { id: "regidors", label: "Grups i regidors", prefixes: ["MUNICIPI_GRUP_", "MUNICIPI_REGIDOR_"] },
  { id: "juntes", label: "Junta de Govern", prefixes: ["MUNICIPI_JUNTA_"] },
  { id: "preparacio", label: "Preparació del ple", prefixes: ["MUNICIPI_PREPARACIO_"] },
  { id: "mocions", label: "Mocions en preparació", prefixes: ["MUNICIPI_MOCIO_"] },
  { id: "coneixement", label: "Base de Coneixement", prefixes: ["MUNICIPI_CONEIXEMENT_"] },
  { id: "programa", label: "Programa electoral", prefixes: ["MUNICIPI_PROGRAMA_"] },
  { id: "tauler", label: "Tauler", prefixes: ["MUNICIPI_SPRINT_", "MUNICIPI_TASCA_", "MUNICIPI_SUBTASCA_", "MUNICIPI_COLUMNES_", "MUNICIPI_COMENTARI_"] },
  { id: "cerca", label: "Cerques", prefixes: ["MUNICIPI_CERCA"] },
  { id: "mcp", label: "IA externa (MCP)", prefixes: ["MCP_"] },
  { id: "auditoria", label: "Auditoria", prefixes: ["MUNICIPI_AUDITORIA_"] },
];

/** Categories de les accions d'un espai parlamentari (filtre de Configuració → Auditoria). */
export const PARLAMENT_AUDIT_CATEGORIES: AuditCategory[] = [
  { id: "acces", label: "Accés i denegacions", prefixes: ["PARLAMENT_ACCESS_DENIED", "PRIVILEGE_ESCALATION_BLOCKED", "PERMISSION_DENIED"] },
  { id: "membres", label: "Membres", prefixes: ["PARLAMENT_MEMBRE_"] },
  { id: "rols", label: "Rols i permisos", prefixes: ["PARLAMENT_ROL_", "PARLAMENT_PERMISOS_"] },
  { id: "configuracio", label: "Configuració de l'espai", prefixes: ["PARLAMENT_CONFIG_", "ESPAI_PARLAMENTARI_"] },
  { id: "tauler", label: "Tauler", prefixes: ["PARLAMENT_SPRINT_", "PARLAMENT_TASCA_", "PARLAMENT_SUBTASCA_", "PARLAMENT_COLUMNES_", "PARLAMENT_COMENTARI_"] },
  { id: "auditoria", label: "Auditoria", prefixes: ["PARLAMENT_AUDITORIA_"] },
  { id: "sincronitzacio", label: "Sincronització", prefixes: ["PARLAMENT_SYNC_"] },
  { id: "iniciatives", label: "Iniciatives", prefixes: ["PARLAMENT_INICIATIVA_"] },
];

/** Categories de les accions de l'Atles d'implantació territorial. */
export const ATLES_AUDIT_CATEGORIES: AuditCategory[] = [
  { id: "implantacio", label: "Implantació i objectius", prefixes: ["ATLES_IMPLANTACIO_", "ATLES_OBJECTIU_", "ATLES_ACTIVITAT_", "ATLES_RECOMPTE_"] },
  { id: "organs", label: "Òrgans i càrrecs", prefixes: ["ATLES_ORGAN_", "ATLES_ORGANIGRAMA_", "ATLES_CARREC_", "ORGANIGRAMA_ATLES_"] },
  { id: "persones", label: "Persones (dades personals)", prefixes: ["ATLES_PERSONA_", "ATLES_PERSONES_"] },
  { id: "candidatures", label: "Eleccions i candidatures", prefixes: ["ATLES_ELECCIO_", "ATLES_CANDIDATURA_", "ATLES_CANDIDATS_"] },
  { id: "regidors", label: "Càrrecs electes", prefixes: ["ATLES_REGIDOR_", "ATLES_REGIDORS_"] },
  { id: "alertes", label: "Alertes", prefixes: ["ATLES_ALERTA_", "ATLES_ALERTES_"] },
  { id: "configuracio", label: "Configuració i abast", prefixes: ["ATLES_CATALEG_", "ATLES_ABAST_"] },
  { id: "dades", label: "Importacions, exportacions i conciliació", prefixes: ["ATLES_IMPORT", "ATLES_EXPORT", "ATLES_INFORME_", "ATLES_CONCILIACIO_"] },
];

export function auditCategoryOf(action: string, categories: AuditCategory[] = MUNICIPI_AUDIT_CATEGORIES): AuditCategory | null {
  return categories.find((c) => c.prefixes.some((p) => action === p || (p.endsWith("_") && action.startsWith(p)))) ?? null;
}

/** Cert si l'acció és una lectura sensible (descàrrega, exportació, consulta de dades personals). */
export function esLecturaSensible(action: string): boolean {
  return /_(DOWNLOAD|EXPORT|PDF|VIEW)$/.test(action) || action === "MCP_TOOL_CALL";
}

// ─── Resultat, severitat i recursos ───────────────────────────────────────────

export const AUDIT_OUTCOME_LABELS: Record<string, string> = {
  SUCCESS: "Correcte",
  FAILURE: "Denegat / fallit",
  ERROR: "Error",
};

export const AUDIT_SEVERITY_LABELS: Record<string, string> = {
  DEBUG: "Depuració",
  INFO: "Informació",
  WARN: "Avís",
  ERROR: "Error",
  CRITICAL: "Crític",
};

export const AUDIT_RESOURCE_LABELS: Record<string, string> = {
  EspaiMunicipal: "Espai municipal",
  EspaiParlamentari: "Espai parlamentari",
  ParlamentMembre: "Membre",
  ParlamentRol: "Rol",
  ParlamentTasca: "Targeta",
  ParlamentSprint: "Sprint",
  ParlamentColumna: "Columna",
  ParlamentSubtasca: "Subtasca",
  ParlamentTascaComentari: "Comentari",
  MunicipiMembre: "Membre",
  MunicipiRol: "Rol",
  User: "Usuari",
  MunicipiDecret: "Decret",
  VideoProjecte: "Projecte d'Altaveu",
  VideoRecurs: "Mitjà d'Altaveu",
  VideoExport: "Exportació d'Altaveu",
  VideoMarca: "Marca d'Altaveu",
  VideoPlantilla: "Plantilla d'Altaveu",
  VideoActiu: "Actiu d'Altaveu",
  VideoComentari: "Comentari d'Altaveu",
  VideoConfiguracio: "Configuració d'Altaveu",
  VideoEnllacRevisio: "Enllaç de revisió d'Altaveu",
  VideoPublicacio: "Publicació d'Altaveu",
  MunicipiConeixementText: "Text de la Base de Coneixement",
  MunicipiMocioArxiu: "Moció de l'arxiu",
  MunicipiMocio: "Moció en preparació",
  MunicipiMocioAdjunt: "Adjunt d'una moció",
  ProgramaElectoral: "Programa electoral",
  ProgramaEix: "Eix del programa",
  ProgramaPunt: "Punt del programa",
  ProgramaElement: "Element del programa",
  ProgramaComentari: "Comentari del programa",
  MunicipiPle: "Ple",
  MunicipiPleDocument: "Document de ple",
  MunicipiAnalisiProposta: "Proposta d'anàlisi IA",
  MunicipiCompromis: "Compromís",
  MunicipiGrup: "Grup municipal",
  MunicipiRegidor: "Regidor/a",
  MunicipiRegidorDocument: "Document de fitxa",
  MunicipiJunta: "Acta de la Junta",
  MunicipiPreparacio: "Preparació del ple",
  MunicipiPreparacioDocument: "Document de preparació",
  MunicipiSprint: "Sprint",
  MunicipiTasca: "Targeta",
  MunicipiTascaComentari: "Comentari",
  MunicipiSubtasca: "Subtasca",
  MunicipiColumna: "Columna",
  McpApiKey: "Clau MCP",
  Cerca: "Cerca",
  AuditLog: "Registre d'auditoria",
  DiaDEleccio: "Elecció (Dia D)",
  DiaDCandidatura: "Candidatura (Dia D)",
  DiaDColegi: "Col·legi electoral",
  DiaDMesa: "Mesa electoral",
  DiaDPersona: "Interventor/apoderat",
  DiaDAssignacio: "Assignació a mesa",
  DiaDCoordinacio: "Coordinació (Dia D)",
  DiaDSessio: "Sessió de camp",
  DiaDAcces: "Accés de camp",
  DiaDIncidencia: "Incidència (Dia D)",
  DiaDSollicitud: "Sol·licitud (Dia D)",
  DiaDActa: "Acta d'escrutini",
  DiaDFitxer: "Foto (Dia D)",
  DiaDMissatge: "Avís (Dia D)",
  DiaDAlertaAck: "Alerta del war room",
};

export function auditResourceLabel(resource: string): string {
  return AUDIT_RESOURCE_LABELS[resource] ?? resource;
}

// ─── CSV ──────────────────────────────────────────────────────────────────────

export interface AuditCsvRow {
  id: string;
  timestamp: string | Date;
  userEmail: string | null;
  action: string;
  resource: string;
  resourceId: string | null;
  outcome: string;
  severity: string;
  ipAddress: string | null;
  userAgent?: string | null;
  espaiId?: string | null;
  details?: unknown;
}

function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : typeof v === "string" ? v : JSON.stringify(v);
  // Evita la injecció de fórmules en obrir el CSV amb un full de càlcul
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** CSV (separat per comes, amb BOM UTF-8 perquè l'Excel respecti els accents). */
export function auditRowsToCsv(rows: AuditCsvRow[]): string {
  const header = ["data_utc", "usuari", "accio", "accio_text", "recurs", "recurs_id", "resultat", "severitat", "ip", "user_agent", "espai_id", "detalls"];
  const lines = rows.map((r) =>
    [
      r.timestamp instanceof Date ? r.timestamp.toISOString() : r.timestamp,
      r.userEmail ?? "",
      r.action,
      auditActionLabel(r.action),
      r.resource,
      r.resourceId ?? "",
      r.outcome,
      r.severity,
      r.ipAddress ?? "",
      r.userAgent ?? "",
      r.espaiId ?? "",
      r.details ?? "",
    ]
      .map(csvCell)
      .join(",")
  );
  return "﻿" + [header.map(csvCell).join(","), ...lines].join("\r\n");
}
