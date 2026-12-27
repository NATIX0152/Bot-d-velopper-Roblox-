// Anti-raid : détecte une vague d'arrivées et bloque les comptes pendant quelques minutes.
import { protectionActive, roleConfigure, salonConfigure } from '../config.js';
import { COULEURS, embed, journaliser } from '../outils.js';
import { ajouterDansFenetre } from './automod.js';
import { prevenir, sanctionner } from './sanctions.js';

const ARRIVEES = 8; // arrivées…
const FENETRE = 15_000; // …en 15 secondes = raid
const DUREE_MODE_RAID = 10 * 60_000;
const COMPTE_RECENT = 30 * 86_400_000; // compte de moins de 30 jours
const MUTE = 60 * 60_000;

const arrivees = new Map();
const raids = new Map(); // serveur -> heure de fin

export const finDuRaid = (serveurId) => (raids.get(serveurId) > Date.now() ? raids.get(serveurId) : null);
export function arreterModeRaid(serveurId) {
  raids.delete(serveurId);
  arrivees.delete(serveurId);
}

async function bloquer(membre) {
  const { guild: serveur, client } = membre;
  const recent = Date.now() - membre.user.createdTimestamp < COMPTE_RECENT;
  try {
    if (recent) {
      await prevenir(membre.user, `🛡️ **${serveur.name}** subit un raid, les nouveaux comptes sont bloqués. Réessaie dans 15 minutes.`);
      await membre.kick('Anti-raid : compte de moins de 30 jours');
    } else {
      await membre.timeout(MUTE, 'Anti-raid');
    }
    await sanctionner(serveur, membre.id, client.user.id, 'auto', 'Anti-raid', recent ? '**Expulsion** (compte récent)' : '**Mute :** 60 min');
  } catch (erreur) {
    console.error(`Anti-raid : impossible de bloquer ${membre.id} :`, erreur.message);
  }
}

/** À appeler pour chaque arrivée. Renvoie true si la personne a été bloquée. */
export async function controlerArrivee(membre) {
  const { guild: serveur } = membre;
  if (membre.user.bot || !protectionActive(serveur.id, 'raid')) return false;

  const vague = ajouterDansFenetre(arrivees, serveur.id, { membre }, FENETRE);
  const dejaEnRaid = Boolean(finDuRaid(serveur.id));
  if (vague.length >= ARRIVEES) raids.set(serveur.id, Date.now() + DUREE_MODE_RAID);
  if (dejaEnRaid) {
    await bloquer(membre);
    return true;
  }
  if (vague.length < ARRIVEES) return false;

  // Le raid commence : on bloque toute la vague et on alerte le staff.
  const staff = roleConfigure(serveur.id, 'staff');
  const alerte = embed(COULEURS.rouge, '🚨 Raid détecté',
    `${vague.length} arrivées en moins de 15 secondes.\nPendant 10 minutes, les comptes de moins de 30 jours sont expulsés et les autres mute 1 h.\nPour arrêter : désactive l'anti-raid dans \`/protections\`.`);
  if (salonConfigure(serveur, 'logs')) {
    await journaliser(serveur, {
      content: staff ? `<@&${staff}>` : undefined,
      embeds: [alerte],
      allowedMentions: { roles: staff ? [staff] : [] },
    });
  }
  for (const { membre: arrivant } of vague) await bloquer(arrivant);
  return true;
}
