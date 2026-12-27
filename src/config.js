// Réglages de chaque serveur, modifiables avec /config.
import { ecrire, lireTous, lireUn } from './bdd.js';

export const SALONS = {
  logs: 'Logs du staff',
  bienvenue: 'Messages de bienvenue',
  suggestions: 'Suggestions',
  bugs: 'Bugs',
  recrutement: 'Recrutement',
  showcase: 'Showcase',
  tickets: 'Tickets (catégorie)',
};

export const ROLES = {
  staff: 'Staff (voit les tickets, gère les demandes)',
  membre: 'Membre (donné après le règlement)',
  auto: 'Rôle automatique (donné à chaque arrivée)',
};

export const PROTECTIONS = {
  nuke: { nom: 'Anti-nuke', description: 'Stoppe un admin ou un bot qui détruit le serveur (salons, rôles, bans en masse)' },
  raid: { nom: 'Anti-raid', description: 'Bloque les arrivées massives de comptes' },
  spam: { nom: 'Anti-spam', description: 'Mute 5 min si trop de messages d\'un coup' },
  liens: { nom: 'Anti-lien', description: 'Supprime les liens, sauf les sites autorisés' },
  invitations: { nom: 'Anti-invitation', description: 'Supprime les invitations vers d\'autres serveurs' },
  insultes: { nom: 'Anti-insulte', description: 'Supprime les insultes et les mots interdits' },
  arnaques: { nom: 'Anti-arnaque', description: 'Supprime les faux sites Roblox et « Robux gratuits »' },
};

export function lireConfig(serveurId, cle) {
  return lireUn('SELECT valeur FROM config WHERE serveur = ? AND cle = ?', serveurId, cle)?.valeur ?? null;
}

export function ecrireConfig(serveurId, cle, valeur) {
  ecrire(
    `INSERT INTO config (serveur, cle, valeur) VALUES (?, ?, ?)
     ON CONFLICT (serveur, cle) DO UPDATE SET valeur = excluded.valeur`,
    serveurId, cle, String(valeur),
  );
}

/** Salon configuré, ou null s'il n'est pas réglé ou a été supprimé. */
export function salonConfigure(serveur, type) {
  const id = lireConfig(serveur.id, `salon_${type}`);
  return id ? serveur.channels.cache.get(id) ?? null : null;
}

export const roleConfigure = (serveurId, type) => lireConfig(serveurId, `role_${type}`);

/** Les protections sont actives par défaut. */
export const protectionActive = (serveurId, type) => lireConfig(serveurId, `protection_${type}`) !== 'non';

export const motsInterdits = (serveurId) =>
  lireTous('SELECT mot FROM mots_interdits WHERE serveur = ? ORDER BY mot', serveurId).map((l) => l.mot);

/** Sites ajoutés par le serveur à la liste autorisée de l'anti-lien. */
export const sitesAutorises = (serveurId) =>
  lireTous('SELECT domaine FROM sites_autorises WHERE serveur = ? ORDER BY domaine', serveurId).map((l) => l.domaine);

/** Personnes et bots ignorés par l'anti-nuke. */
export const estDeConfiance = (serveurId, membreId) =>
  Boolean(lireUn('SELECT 1 FROM confiance WHERE serveur = ? AND membre = ?', serveurId, membreId));
