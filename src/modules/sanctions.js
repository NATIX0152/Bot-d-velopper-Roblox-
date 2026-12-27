// Historique des sanctions + messages privés aux personnes sanctionnées.
import { ecrire } from '../bdd.js';
import { COULEURS, embed, journaliser } from '../outils.js';

export const TYPES = {
  ban: '🔨 Bannissement', unban: '🕊️ Débannissement', kick: '👢 Expulsion',
  mute: '🔇 Mute', unmute: '🔊 Fin de mute', warn: '⚠️ Avertissement', auto: '🤖 Protection automatique',
};

export function enregistrerSanction(serveur, membreId, moderateurId, type, raison) {
  const { lastInsertRowid } = ecrire(
    'INSERT INTO sanctions (serveur, membre, moderateur, type, raison, cree_le) VALUES (?, ?, ?, ?, ?, ?)',
    serveur.id, membreId, moderateurId, type, raison, Date.now(),
  );
  return Number(lastInsertRowid);
}

/** Enregistre la sanction et l'envoie dans les logs. */
export async function sanctionner(serveur, membreId, moderateurId, type, raison, detail = '') {
  const id = enregistrerSanction(serveur, membreId, moderateurId, type, raison);
  await journaliser(serveur, embed(COULEURS.rouge, TYPES[type],
    `**Membre :** <@${membreId}> (\`${membreId}\`)\n**Par :** <@${moderateurId}>\n**Raison :** ${raison}${detail ? `\n${detail}` : ''}`)
    .setFooter({ text: `Sanction n°${id}` }));
  return id;
}

/** Prévient la personne en privé ; ne bloque jamais si ses MP sont fermés. */
export const prevenir = (utilisateur, texte) => utilisateur.send(texte).then(() => true, () => false);
