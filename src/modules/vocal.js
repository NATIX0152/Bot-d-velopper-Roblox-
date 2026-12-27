// Vocales verrouillées : on déplace ceux qui entrent et on demande l'accès dans le chat de la vocale.
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, PermissionFlagsBits,
} from 'discord.js';
import { ecrire, lireTous, lireUn } from '../bdd.js';
import { ErreurUtilisateur, estStaff, prive } from '../outils.js';
import { prevenir } from './sanctions.js';

const ATTENTE_APRES_REFUS = 60_000; // une nouvelle demande est possible 1 minute après un refus

export const verrouDe = (salonId) => lireUn('SELECT * FROM vocaux_lock WHERE salon = ?', salonId);
const aAcces = (salonId, membreId) =>
  Boolean(lireUn('SELECT 1 FROM vocaux_acces WHERE salon = ? AND membre = ?', salonId, membreId));
const donnerAcces = (salonId, membreId) =>
  ecrire('INSERT OR IGNORE INTO vocaux_acces (salon, membre) VALUES (?, ?)', salonId, membreId);

export const peutGerer = (membre, verrou) =>
  verrou.proprietaire === membre.id || estStaff(membre) || membre.permissions.has(PermissionFlagsBits.MoveMembers);

const humains = (salon) => salon.members.filter((m) => !m.user.bot);
const envoyer = (salon, contenu) =>
  salon.send(contenu).catch((e) => console.error(`Chat vocal de ${salon.name} :`, e.message));

export function verrouiller(salon, membre) {
  if (salon.type !== ChannelType.GuildVoice) throw new ErreurUtilisateur('❌ Seules les vocales classiques peuvent être lock.');
  if (salon.id === salon.guild.afkChannelId) throw new ErreurUtilisateur('❌ La vocale AFK ne peut pas être lock.');
  if (verrouDe(salon.id)) throw new ErreurUtilisateur('🔒 Cette vocale est déjà lock.');
  if (!humains(salon).size) throw new ErreurUtilisateur('❌ Il n\'y a personne dans cette vocale.');
  const manque = salon.permissionsFor(salon.guild.members.me).missing(['ViewChannel', 'Connect', 'MoveMembers', 'SendMessages']);
  if (manque.length) {
    throw new ErreurUtilisateur(`❌ Il me manque des permissions dans cette vocale : ${manque.join(', ')}.`);
  }
  const proprietaire = salon.members.has(membre.id) ? membre.id : humains(salon).first().id;
  ecrire('INSERT INTO vocaux_lock (salon, serveur, proprietaire) VALUES (?, ?, ?)', salon.id, salon.guild.id, proprietaire);
  for (const present of humains(salon).values()) donnerAcces(salon.id, present.id);
  return proprietaire;
}

/** Supprime le verrou et désactive les boutons des demandes en attente. */
export async function deverrouiller(salonId, salon = null) {
  const demandes = lireTous("SELECT * FROM vocaux_demandes WHERE salon = ? AND statut = 'attente'", salonId);
  ecrire('DELETE FROM vocaux_lock WHERE salon = ?', salonId);
  ecrire('DELETE FROM vocaux_acces WHERE salon = ?', salonId);
  ecrire('DELETE FROM vocaux_demandes WHERE salon = ?', salonId);
  if (!salon) return;
  for (const demande of demandes) {
    if (!demande.message) continue;
    await salon.messages
      .edit(demande.message, { content: `🔓 La vocale n'est plus lock, <@${demande.membre}> peut entrer.`, components: [], allowedMentions: { parse: [] } })
      .catch(() => {});
  }
}

/** Vocale au hasard, non lock, où la personne a le droit d'aller et où il reste de la place. */
function vocaleAuHasard(salon, membre) {
  const { guild: serveur } = salon;
  return serveur.channels.cache.filter((s) =>
    s.type === ChannelType.GuildVoice
    && s.id !== salon.id
    && s.id !== serveur.afkChannelId
    && !verrouDe(s.id)
    && !(s.userLimit && s.members.size >= s.userLimit)
    && s.permissionsFor(membre).has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect])
    && s.permissionsFor(serveur.members.me).has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.MoveMembers]),
  ).random() ?? null;
}

async function refouler(salon, membre) {
  const cible = vocaleAuHasard(salon, membre);
  try {
    // Sans autre vocale disponible, « null » déconnecte la personne.
    await membre.voice.setChannel(cible, 'Vocale lock');
  } catch (erreur) {
    console.error(`Vocale lock : impossible de déplacer ${membre.id} :`, erreur.message);
  }
  await demanderAcces(salon, membre);
}

async function demanderAcces(salon, membre) {
  const refus = lireUn(
    "SELECT 1 FROM vocaux_demandes WHERE salon = ? AND membre = ? AND statut = 'refuse' AND traite_le > ?",
    salon.id, membre.id, Date.now() - ATTENTE_APRES_REFUS,
  );
  if (refus) return;
  // Une seule demande en attente par personne et par vocale.
  const { changes, lastInsertRowid } = ecrire('INSERT OR IGNORE INTO vocaux_demandes (salon, membre) VALUES (?, ?)', salon.id, membre.id);
  if (!changes) return;

  const id = Number(lastInsertRowid);
  const { proprietaire } = verrouDe(salon.id);
  const message = await envoyer(salon, {
    content: `🔔 <@${proprietaire}>, <@${membre.id}> demande à rejoindre la vocale.`,
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`vocal:accepter:${id}`).setLabel('Accepter').setEmoji('✅').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`vocal:refuser:${id}`).setLabel('Refuser').setEmoji('❌').setStyle(ButtonStyle.Danger),
    )],
    allowedMentions: { users: [proprietaire] },
  });
  if (!message) {
    ecrire('DELETE FROM vocaux_demandes WHERE id = ?', id);
    return;
  }
  ecrire('UPDATE vocaux_demandes SET message = ? WHERE id = ?', message.id, id);
  await prevenir(membre.user, `🔒 La vocale **${salon.name}** (${salon.guild.name}) est lock. Ta demande d'accès a été envoyée, tu seras déplacé·e dedans si elle est acceptée.`);
}

/** Clic sur Accepter ou Refuser. */
export async function boutonVocal(interaction, action, id) {
  const demande = lireUn('SELECT * FROM vocaux_demandes WHERE id = ?', Number(id));
  const verrou = demande && verrouDe(demande.salon);
  if (!verrou || demande.statut !== 'attente') {
    return interaction.reply(prive('⌛ Cette demande n\'est plus valable.'));
  }
  if (!peutGerer(interaction.member, verrou)) {
    return interaction.reply(prive(`❌ Seuls <@${verrou.proprietaire}> et le staff peuvent répondre.`));
  }

  const accepte = action === 'accepter';
  ecrire('UPDATE vocaux_demandes SET statut = ?, traite_le = ? WHERE id = ?', accepte ? 'accepte' : 'refuse', Date.now(), demande.id);
  if (accepte) donnerAcces(demande.salon, demande.membre);
  await interaction.update({
    content: accepte
      ? `✅ <@${demande.membre}> accepté·e par <@${interaction.user.id}>.`
      : `❌ <@${demande.membre}> refusé·e par <@${interaction.user.id}>.`,
    components: [],
    allowedMentions: { parse: [] },
  });
  if (!accepte) return undefined;

  const membre = await interaction.guild.members.fetch(demande.membre).catch(() => null);
  if (membre?.voice.channelId === demande.salon) return undefined;
  if (!membre?.voice.channelId) {
    return interaction.followUp(prive('ℹ️ Cette personne n\'est plus en vocal, mais elle peut maintenant entrer directement.'));
  }
  try {
    await membre.voice.setChannel(demande.salon, 'Demande acceptée');
  } catch (erreur) {
    console.error('Vocale lock : retour impossible :', erreur.message);
    return interaction.followUp(prive('⚠️ Je n\'ai pas réussi à déplacer cette personne, mais elle peut entrer directement.'));
  }
  return undefined;
}

/** Après un départ : vocale vide = plus de verrou ; propriétaire parti = quelqu'un d'autre prend la main. */
async function apresDepart(salon) {
  const verrou = verrouDe(salon.id);
  if (!verrou) return;
  const restants = humains(salon).filter((m) => aAcces(salon.id, m.id));
  if (!restants.size) {
    await deverrouiller(salon.id, salon);
    await envoyer(salon, '🔓 La vocale est vide : elle n\'est plus lock.');
  } else if (!restants.has(verrou.proprietaire)) {
    const suivant = restants.first();
    ecrire('UPDATE vocaux_lock SET proprietaire = ? WHERE salon = ?', suivant.id, salon.id);
    await envoyer(salon, { content: `👑 <@${suivant.id}> gère maintenant la vocale lock.`, allowedMentions: { users: [suivant.id] } });
  }
}

/** Branché sur chaque changement de vocale. */
export async function surChangementVocal(ancien, nouveau) {
  if (ancien.channelId === nouveau.channelId) return;
  const membre = nouveau.member ?? ancien.member;
  if (!membre || membre.user.bot) return;
  if (nouveau.channel && verrouDe(nouveau.channelId) && !aAcces(nouveau.channelId, membre.id)) {
    await refouler(nouveau.channel, membre);
  }
  if (ancien.channel) await apresDepart(ancien.channel);
}

/** Au démarrage : remet les verrous en accord avec ce qui s'est passé pendant l'arrêt du bot. */
export async function synchroniserVocaux(client) {
  for (const verrou of lireTous('SELECT * FROM vocaux_lock')) {
    const serveur = client.guilds.cache.get(verrou.serveur);
    if (!serveur) continue; // serveur momentanément indisponible : on ne touche à rien
    const salon = serveur.channels.cache.get(verrou.salon);
    if (!salon) {
      await deverrouiller(verrou.salon);
      continue;
    }
    for (const membre of humains(salon).values()) {
      if (!aAcces(salon.id, membre.id)) await refouler(salon, membre);
    }
    await apresDepart(salon);
  }
}
