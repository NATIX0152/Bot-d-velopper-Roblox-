// Protections qui agissent sur les messages : spam, liens, invitations, insultes, arnaques.
import { PermissionFlagsBits } from 'discord.js';
import { motsInterdits, protectionActive, sitesAutorises } from '../config.js';
import { COULEURS, ErreurUtilisateur, embed, estStaff, journaliser, tronquer } from '../outils.js';
import {
  contientArnaque, contientCookie, extraireInvitations, lienInterdit, masquerCookies, trouverInsulte,
} from './detection.js';
import { prevenir, sanctionner } from './sanctions.js';

const SPAM_MESSAGES = 6; // messages…
const SPAM_FENETRE = 5_000; // …en 5 secondes
const SPAM_MUTE = 5 * 60_000;
const RECIDIVE_NOMBRE = 3; // 3 messages supprimés…
const RECIDIVE_FENETRE = 10 * 60_000; // …en 10 minutes
const RECIDIVE_MUTE = 60 * 60_000;

const messagesRecents = new Map();
const infractions = new Map();
/** Messages supprimés par le bot : évite un deuxième log « message supprimé ». */
export const supprimesParLeBot = new Set();

/** Ajoute un élément daté et renvoie ceux qui sont encore dans la fenêtre de temps. */
export function ajouterDansFenetre(map, cle, element, fenetre, maintenant = Date.now()) {
  const liste = (map.get(cle) ?? []).filter((e) => maintenant - e.date < fenetre);
  liste.push({ ...element, date: maintenant });
  map.set(cle, liste);
  return liste;
}

// Vide régulièrement les compteurs pour ne pas remplir la mémoire.
setInterval(() => {
  const maintenant = Date.now();
  for (const [map, fenetre] of [[messagesRecents, SPAM_FENETRE], [infractions, RECIDIVE_FENETRE]]) {
    for (const [cle, liste] of map) if (maintenant - liste.at(-1).date > fenetre) map.delete(cle);
  }
}, 60_000).unref();

async function invitationExterne(serveur, texte) {
  for (const code of extraireInvitations(texte)) {
    const invitation = await serveur.client.fetchInvite(code).catch(() => null);
    if (invitation?.guild?.id !== serveur.id) return true;
  }
  return false;
}

/** Cherche un problème dans un texte. Renvoie { type, avis } ou null. */
export async function analyserTexte(serveur, texte) {
  const actif = (type) => protectionActive(serveur.id, type);
  if (actif('arnaques') && contientCookie(texte)) {
    return {
      type: 'Cookie Roblox',
      avis: '🔐 ton message contenait un cookie Roblox : avec ça, on peut voler le compte. Déconnecte toutes les sessions dans les paramètres de sécurité Roblox pour l\'annuler.',
    };
  }
  if (actif('arnaques') && contientArnaque(texte)) {
    return { type: 'Arnaque Roblox', avis: '🎣 les faux sites Roblox et les « Robux gratuits » sont interdits.' };
  }
  if (actif('invitations') && await invitationExterne(serveur, texte)) {
    return { type: 'Invitation Discord', avis: '📨 les invitations vers d\'autres serveurs sont interdites.' };
  }
  if (actif('liens')) {
    const site = lienInterdit(texte, sitesAutorises(serveur.id));
    if (site) return { type: `Lien interdit (${site})`, avis: '🔗 ce lien n\'est pas autorisé ici.' };
  }
  if (actif('insultes') && trouverInsulte(texte, motsInterdits(serveur.id))) {
    return { type: 'Insulte ou mot interdit', avis: '🤬 reste respectueux, s\'il te plaît.' };
  }
  return null;
}

/** Même contrôle pour les textes envoyés par commande (/showcase, /suggestion…). */
export async function verifierTextes(interaction, ...textes) {
  if (estStaff(interaction.member)) return;
  const probleme = await analyserTexte(interaction.guild, textes.filter(Boolean).join('\n'));
  if (probleme) throw new ErreurUtilisateur(`❌ Refusé : ${probleme.avis}`);
}

async function supprimer(message) {
  supprimesParLeBot.add(message.id);
  setTimeout(() => supprimesParLeBot.delete(message.id), 60_000).unref();
  await message.delete().catch(() => {});
}

async function muter(message, duree, raison) {
  const { member: membre, guild: serveur, client } = message;
  if (!membre.moderatable) return false;
  await membre.timeout(duree, raison);
  await sanctionner(serveur, membre.id, client.user.id, 'auto', raison, `**Mute :** ${duree / 60_000} min`);
  await prevenir(membre.user, `🔇 Tu es mute ${duree / 60_000} min sur **${serveur.name}**. Raison : ${raison}`);
  return true;
}

async function avertirDansSalon(message, avis) {
  const envoi = await message.channel
    .send({ content: `<@${message.author.id}>, ${avis}`, allowedMentions: { users: [message.author.id] } })
    .catch(() => null);
  if (envoi) setTimeout(() => envoi.delete().catch(() => {}), 8_000).unref();
}

/** Contrôle un message. Renvoie true s'il a été bloqué. */
export async function controlerMessage(message, { modifie = false } = {}) {
  const { guild: serveur, member: membre } = message;
  if (!serveur || !membre || message.author.bot) return false;
  if (estStaff(membre) || membre.permissions.has(PermissionFlagsBits.ManageGuild)) return false;
  const cle = `${serveur.id}:${membre.id}`;

  const probleme = message.content ? await analyserTexte(serveur, message.content) : null;
  if (probleme) {
    await supprimer(message);
    await journaliser(serveur, embed(COULEURS.orange, `🛡️ ${probleme.type}`,
      `Message de <@${membre.id}> supprimé dans <#${message.channelId}> :\n>>> ${tronquer(masquerCookies(message.content), 1500)}`));
    await avertirDansSalon(message, probleme.avis);
    const recentes = ajouterDansFenetre(infractions, cle, {}, RECIDIVE_FENETRE);
    if (recentes.length >= RECIDIVE_NOMBRE) {
      infractions.delete(cle);
      await muter(message, RECIDIVE_MUTE, `${RECIDIVE_NOMBRE} messages interdits en 10 minutes`);
    }
    return true;
  }

  if (modifie || !protectionActive(serveur.id, 'spam')) return false;
  const recents = ajouterDansFenetre(messagesRecents, cle, { message }, SPAM_FENETRE);
  if (recents.length < SPAM_MESSAGES) return false;
  messagesRecents.delete(cle);
  // Le mute d'abord : il coupe le spam pendant que les messages sont supprimés.
  await muter(message, SPAM_MUTE, `Spam (${recents.length} messages en 5 secondes)`);
  await Promise.all(recents.map((r) => supprimer(r.message)));
  await avertirDansSalon(message, '🐌 doucement, pas de spam !');
  return true;
}
