// Compte les messages et le temps passé en vocal.
import { ecrire, jour, lireTous, lireUn } from '../bdd.js';

const sessions = new Map(); // « serveur:membre » -> heure du dernier enregistrement

function ajouter(serveurId, membreId, messages, secondes) {
  ecrire(
    `INSERT INTO activite (serveur, membre, jour, messages, vocal_s) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (serveur, membre, jour) DO UPDATE
     SET messages = messages + excluded.messages, vocal_s = vocal_s + excluded.vocal_s`,
    serveurId, membreId, jour(), messages, secondes,
  );
}

export const compterMessage = (message) => ajouter(message.guild.id, message.author.id, 1, 0);

function enregistrer(cle, fin) {
  const secondes = Math.floor((Date.now() - sessions.get(cle)) / 1000);
  const [serveurId, membreId] = cle.split(':');
  if (secondes > 0) ajouter(serveurId, membreId, 0, secondes);
  if (fin) sessions.delete(cle);
  else sessions.set(cle, sessions.get(cle) + secondes * 1000);
}

/** Enregistre toutes les vocales en cours (toutes les 5 min, avant /stats et à l'arrêt). */
export const enregistrerSessions = () => { for (const cle of sessions.keys()) enregistrer(cle, false); };

export function suivreVocal(ancien, nouveau) {
  const membre = nouveau.member ?? ancien.member;
  if (!membre || membre.user.bot) return;
  const cle = `${nouveau.guild.id}:${membre.id}`;
  const enVocal = Boolean(nouveau.channelId) && nouveau.channelId !== nouveau.guild.afkChannelId;
  if (enVocal && !sessions.has(cle)) sessions.set(cle, Date.now());
  if (!enVocal && sessions.has(cle)) enregistrer(cle, true);
}

/** Au démarrage : commence à compter pour les gens déjà en vocal. */
export function demarrerSessions(client) {
  for (const serveur of client.guilds.cache.values()) {
    for (const etat of serveur.voiceStates.cache.values()) suivreVocal(etat, etat);
  }
}

const TOTAUX = 'COALESCE(SUM(messages), 0) AS messages, COALESCE(SUM(vocal_s), 0) AS vocal';

export function statsMembre(serveurId, membreId) {
  const lire = (depuis) => lireUn(
    `SELECT ${TOTAUX} FROM activite WHERE serveur = ? AND membre = ? AND jour >= ?`, serveurId, membreId, depuis);
  return { total: lire('0000'), semaine: lire(jour(-6)) };
}

export function statsServeur(serveurId) {
  const lire = (depuis) => lireUn(`SELECT ${TOTAUX} FROM activite WHERE serveur = ? AND jour >= ?`, serveurId, depuis);
  const top = (colonne) => lireTous(
    `SELECT membre, SUM(${colonne}) AS valeur FROM activite WHERE serveur = ? AND jour >= ?
     GROUP BY membre HAVING valeur > 0 ORDER BY valeur DESC LIMIT 5`, serveurId, jour(-6));
  return { total: lire('0000'), semaine: lire(jour(-6)), topMessages: top('messages'), topVocal: top('vocal_s') };
}
