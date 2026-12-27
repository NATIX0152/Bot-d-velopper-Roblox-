// Anti-nuke : si quelqu'un détruit le serveur à toute vitesse, on lui retire ses pouvoirs.
import { AuditLogEvent, PermissionsBitField } from 'discord.js';
import { estDeConfiance, protectionActive } from '../config.js';
import { COULEURS, PERMISSIONS_SENSIBLES, embed, journaliser } from '../outils.js';
import { ajouterDansFenetre } from './automod.js';
import { prevenir, sanctionner } from './sanctions.js';

const ACTIONS_MAX = 5; // actions dangereuses…
const FENETRE = 10_000; // …en 10 secondes

const ACTIONS = {
  [AuditLogEvent.ChannelDelete]: 'suppression de salon',
  [AuditLogEvent.ChannelCreate]: 'création de salon',
  [AuditLogEvent.RoleDelete]: 'suppression de rôle',
  [AuditLogEvent.RoleCreate]: 'création de rôle',
  [AuditLogEvent.MemberBanAdd]: 'bannissement',
  [AuditLogEvent.MemberKick]: 'expulsion',
  [AuditLogEvent.WebhookCreate]: 'création de webhook',
};

const historique = new Map();
const enCours = new Set();

/** Retire les pouvoirs d'un humain, ou expulse un bot. Renvoie ce qui a été fait, ou null. */
async function neutraliser(serveur, coupableId) {
  const membre = await serveur.members.fetch(coupableId).catch(() => null);
  if (!membre) return null;
  try {
    if (membre.user.bot) {
      if (!membre.kickable) return null;
      await membre.kick('Anti-nuke');
      return 'bot expulsé';
    }
    if (!membre.manageable) return null;
    const dangereux = membre.roles.cache.filter((r) => r.id !== serveur.id && !r.managed
      && new PermissionsBitField(r.permissions).any(PERMISSIONS_SENSIBLES));
    if (!dangereux.size) return null;
    await membre.roles.remove(dangereux, 'Anti-nuke');
    return `rôles retirés : ${dangereux.map((r) => r.name).join(', ')}`;
  } catch (erreur) {
    console.error('Anti-nuke :', erreur.message);
    return null;
  }
}

/** Compte une action dangereuse et réagit s'il y en a trop. */
export async function compterAction(serveur, auteurId, action) {
  if (!protectionActive(serveur.id, 'nuke')) return false;
  if (!auteurId || auteurId === serveur.client.user.id || auteurId === serveur.ownerId) return false;
  if (estDeConfiance(serveur.id, auteurId)) return false;

  const cle = `${serveur.id}:${auteurId}`;
  const recentes = ajouterDansFenetre(historique, cle, { action }, FENETRE);
  if (recentes.length < ACTIONS_MAX || enCours.has(cle)) return false;

  enCours.add(cle);
  try {
    historique.delete(cle);
    const resultat = await neutraliser(serveur, auteurId);
    const details = [...new Set(recentes.map((r) => r.action))].join(', ');
    const suite = resultat
      ? `✅ Stoppé : ${resultat}.`
      : '❌ Je n\'ai pas pu le stopper : mon rôle doit être tout en haut de la liste. **Agis vite !**';
    const texte = `<@${auteurId}> (\`${auteurId}\`) a fait ${recentes.length} actions dangereuses en moins de 10 secondes (${details}).\n${suite}`;
    if (resultat) await sanctionner(serveur, auteurId, serveur.client.user.id, 'auto', `Anti-nuke (${details})`, resultat);
    await journaliser(serveur, embed(COULEURS.rouge, '☢️ Anti-nuke déclenché', texte));
    const proprietaire = await serveur.fetchOwner().catch(() => null);
    if (proprietaire) await prevenir(proprietaire.user, `☢️ **Anti-nuke sur ${serveur.name}**\n${texte}`);
    return true;
  } finally {
    enCours.delete(cle);
  }
}

/** Branché sur le journal d'audit de Discord. */
export async function surJournalAudit(entree, serveur) {
  const action = ACTIONS[entree.action];
  if (action) await compterAction(serveur, entree.executorId, action);
}
