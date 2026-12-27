// Logs des messages supprimés/modifiés et des arrivées/départs.
import { supprimesParLeBot } from './modules/automod.js';
import { masquerCookies } from './modules/detection.js';
import { COULEURS, embed, journaliser, tronquer } from './outils.js';

const citer = (texte) => (texte ? `>>> ${tronquer(masquerCookies(texte), 1500)}` : '*(pas de texte)*');

export async function logSuppression(message) {
  if (!message.guild || message.author?.bot || supprimesParLeBot.has(message.id)) return;
  await journaliser(message.guild, embed(COULEURS.rouge, '🗑️ Message supprimé', message.partial
    ? `Dans <#${message.channelId}>. Message trop ancien : contenu inconnu.`
    : `De <@${message.author.id}> dans <#${message.channelId}>${message.attachments.size ? ` (${message.attachments.size} fichier(s))` : ''} :\n${citer(message.content)}`));
}

export async function logSuppressionMasse(messages, salon) {
  await journaliser(salon.guild, embed(COULEURS.rouge, '🧹 Messages supprimés', `${messages.size} messages supprimés dans <#${salon.id}>.`));
}

export async function logModification(ancien, nouveau) {
  if (!nouveau.guild || nouveau.author?.bot || ancien.partial || ancien.content === nouveau.content) return;
  await journaliser(nouveau.guild, embed(COULEURS.orange, '✏️ Message modifié',
    `De <@${nouveau.author.id}> dans <#${nouveau.channelId}> ([voir](${nouveau.url}))`).addFields(
    { name: 'Avant', value: tronquer(masquerCookies(ancien.content) || '*(vide)*', 1024) },
    { name: 'Après', value: tronquer(masquerCookies(nouveau.content) || '*(vide)*', 1024) }));
}

export const logArrivee = (membre) => journaliser(membre.guild, embed(COULEURS.vert, '📥 Arrivée',
  `<@${membre.id}> (${membre.user.tag})\nCompte créé <t:${Math.floor(membre.user.createdTimestamp / 1000)}:R>`));

export const logDepart = (membre) => journaliser(membre.guild, embed(COULEURS.gris, '📤 Départ', `<@${membre.id}> (${membre.user?.tag ?? membre.id})`));
