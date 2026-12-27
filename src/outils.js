// Petites fonctions utilisées partout.
import { EmbedBuilder, MessageFlags, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { roleConfigure, salonConfigure } from './config.js';
import { estLienSuspect } from './modules/detection.js';

export const COULEURS = {
  bleu: 0x3b82f6,
  vert: 0x22c55e,
  orange: 0xf59e0b,
  rouge: 0xef4444,
  gris: 0x6b7280,
};

export const embed = (couleur, titre, description) => {
  const e = new EmbedBuilder().setColor(couleur);
  if (titre) e.setTitle(tronquer(titre, 256));
  if (description) e.setDescription(tronquer(description, 4096));
  return e;
};

export function tronquer(texte, max) {
  return texte.length > max ? `${texte.slice(0, max - 1)}…` : texte;
}

/** Réponse visible uniquement par la personne qui a fait la commande. */
export function prive(contenu) {
  return typeof contenu === 'string'
    ? { content: contenu, flags: MessageFlags.Ephemeral }
    : { ...contenu, flags: MessageFlags.Ephemeral };
}

/** Erreur prévue : son message est montré tel quel à l'utilisateur. */
export class ErreurUtilisateur extends Error {}

export function estStaff(membre) {
  if (membre.permissions.has(PermissionFlagsBits.ManageMessages)) return true;
  const role = roleConfigure(membre.guild.id, 'staff');
  return Boolean(role && membre.roles.cache.has(role));
}

export const PERMISSIONS_SENSIBLES = [
  'Administrator', 'ManageGuild', 'ManageRoles', 'ManageChannels', 'ManageMessages', 'ManageWebhooks',
  'ManageNicknames', 'KickMembers', 'BanMembers', 'ModerateMembers', 'MoveMembers', 'MuteMembers',
  'DeafenMembers', 'MentionEveryone', 'ViewAuditLog',
];

/** Explique pourquoi le bot ne doit (ou ne peut) pas donner ce rôle. Renvoie null si tout va bien. */
export function problemeRole(role) {
  if (role.id === role.guild.id) return 'Le rôle @everyone ne peut pas être utilisé ici.';
  if (role.managed) return `Le rôle **${role.name}** est géré par une application, je ne peux pas le donner.`;
  if (new PermissionsBitField(role.permissions).any(PERMISSIONS_SENSIBLES)) {
    return `Le rôle **${role.name}** a des permissions de staff : trop dangereux à distribuer automatiquement.`;
  }
  if (role.guild.members.me.roles.highest.comparePositionTo(role) <= 0) {
    return `Le rôle **${role.name}** est au-dessus du mien. Dans Paramètres du serveur > Rôles, place mon rôle plus haut.`;
  }
  return null;
}

/** Envoie un message dans le salon de logs, s'il est configuré. */
export async function journaliser(serveur, contenu) {
  const salon = salonConfigure(serveur, 'logs');
  if (!salon) return;
  const message = contenu instanceof EmbedBuilder ? { embeds: [contenu.setTimestamp()] } : contenu;
  await salon.send(message).catch((e) => console.error(`Logs impossibles (${serveur.name}) :`, e.message));
}

export function dureeLisible(secondes) {
  const h = Math.floor(secondes / 3600);
  const m = Math.floor((secondes % 3600) / 60);
  if (h) return `${h} h ${String(m).padStart(2, '0')}`;
  return `${m} min`;
}

export const nombre = (n) => new Intl.NumberFormat('fr-FR').format(n);

/** Vérifie un lien http(s) ; renvoie le lien propre ou lève une erreur claire. */
export function verifierLien(texte) {
  if (!texte) return null;
  let url = null;
  try {
    url = new URL(texte);
  } catch { /* lien illisible : refusé juste en dessous */ }
  if (!url || !['https:', 'http:'].includes(url.protocol)) {
    throw new ErreurUtilisateur('❌ Ce lien n\'est pas valide (il doit commencer par https://).');
  }
  if (estLienSuspect(url)) throw new ErreurUtilisateur('❌ Ce lien ressemble à un faux site Roblox.');
  return url.href;
}
