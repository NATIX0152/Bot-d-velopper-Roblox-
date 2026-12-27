// /ban /unban /kick /mute /unmute /warn /unwarn /historique /clear /slowmode
import { PermissionFlagsBits as P, SlashCommandBuilder } from 'discord.js';
import { ecrire, lireTous } from '../bdd.js';
import { compterAction } from '../modules/antinuke.js';
import { TYPES, prevenir, sanctionner } from '../modules/sanctions.js';
import { COULEURS, ErreurUtilisateur, embed, prive, tronquer } from '../outils.js';

const commande = (nom, description, permission) =>
  new SlashCommandBuilder().setName(nom).setDescription(description).setDefaultMemberPermissions(permission);
const optMembre = (o) => o.setName('membre').setDescription('La personne concernée').setRequired(true);
const optRaison = (o) => o.setName('raison').setDescription('La raison').setMaxLength(300);
const raisonDe = (i) => i.options.getString('raison') ?? 'Aucune raison donnée';
const raisonAudit = (i) => tronquer(`${raisonDe(i)} (par ${i.user.tag})`, 512);

/** Vérifie que la sanction est permise (hiérarchie des rôles). */
export function verifierCible(interaction, membre) {
  const { guild: serveur, member: auteur } = interaction;
  if (membre.id === auteur.id) throw new ErreurUtilisateur('❌ Tu ne peux pas te sanctionner toi-même.');
  if (membre.id === interaction.client.user.id) throw new ErreurUtilisateur('❌ Je ne peux pas me sanctionner moi-même.');
  if (membre.id === serveur.ownerId) throw new ErreurUtilisateur('❌ C\'est le propriétaire du serveur.');
  if (auteur.id !== serveur.ownerId && auteur.roles.highest.comparePositionTo(membre.roles.highest) <= 0) {
    throw new ErreurUtilisateur('❌ Cette personne a un rôle égal ou supérieur au tien.');
  }
}

function membreCible(interaction) {
  const membre = interaction.options.getMember('membre');
  if (!membre) throw new ErreurUtilisateur('❌ Cette personne n\'est pas sur le serveur.');
  verifierCible(interaction, membre);
  return membre;
}

const tropHaut = () => new ErreurUtilisateur('❌ Je ne peux pas : mon rôle doit être plus haut que le sien (Paramètres du serveur > Rôles).');
const annonce = (interaction, type, id, texte) =>
  interaction.editReply({ embeds: [embed(COULEURS.rouge, TYPES[type], texte).setFooter({ text: `Sanction n°${id}` })] });

const ban = {
  data: commande('ban', 'Bannir quelqu\'un', P.BanMembers)
    .addUserOption(optMembre).addStringOption(optRaison)
    .addIntegerOption((o) => o.setName('supprimer_messages').setDescription('Supprimer ses messages des derniers jours (0 à 7)').setMinValue(0).setMaxValue(7)),
  async executer(interaction) {
    const cible = interaction.options.getUser('membre');
    const membre = interaction.options.getMember('membre');
    if (membre) {
      verifierCible(interaction, membre);
      if (!membre.bannable) throw tropHaut();
    }
    await interaction.deferReply();
    if (membre) await prevenir(cible, `🔨 Tu as été banni·e de **${interaction.guild.name}**. Raison : ${raisonDe(interaction)}`);
    await interaction.guild.bans.create(cible.id, {
      reason: raisonAudit(interaction),
      deleteMessageSeconds: (interaction.options.getInteger('supprimer_messages') ?? 0) * 86_400,
    });
    const id = await sanctionner(interaction.guild, cible.id, interaction.user.id, 'ban', raisonDe(interaction));
    await annonce(interaction, 'ban', id, `<@${cible.id}> est banni·e.\n**Raison :** ${raisonDe(interaction)}`);
    // Un modérateur qui bannit à la chaîne avec le bot est aussi surveillé par l'anti-nuke.
    await compterAction(interaction.guild, interaction.user.id, 'bannissement');
  },
};

const unban = {
  data: commande('unban', 'Débannir quelqu\'un', P.BanMembers)
    .addStringOption((o) => o.setName('id').setDescription('L\'identifiant Discord de la personne').setRequired(true))
    .addStringOption(optRaison),
  async executer(interaction) {
    const id = interaction.options.getString('id').trim();
    if (!/^\d{17,20}$/.test(id)) throw new ErreurUtilisateur('❌ Donne l\'identifiant (une suite de 17 à 20 chiffres).');
    await interaction.deferReply();
    if (!await interaction.guild.bans.fetch(id).catch(() => null)) throw new ErreurUtilisateur('❌ Cette personne n\'est pas bannie.');
    await interaction.guild.bans.remove(id, raisonAudit(interaction));
    await sanctionner(interaction.guild, id, interaction.user.id, 'unban', raisonDe(interaction));
    await interaction.editReply(`🕊️ <@${id}> est débanni·e.`);
  },
};

const kick = {
  data: commande('kick', 'Expulser quelqu\'un', P.KickMembers).addUserOption(optMembre).addStringOption(optRaison),
  async executer(interaction) {
    const membre = membreCible(interaction);
    if (!membre.kickable) throw tropHaut();
    await interaction.deferReply();
    await prevenir(membre.user, `👢 Tu as été expulsé·e de **${interaction.guild.name}**. Raison : ${raisonDe(interaction)}`);
    await membre.kick(raisonAudit(interaction));
    const id = await sanctionner(interaction.guild, membre.id, interaction.user.id, 'kick', raisonDe(interaction));
    await annonce(interaction, 'kick', id, `<@${membre.id}> est expulsé·e.\n**Raison :** ${raisonDe(interaction)}`);
    await compterAction(interaction.guild, interaction.user.id, 'expulsion');
  },
};

const DUREES = [['5 minutes', 5], ['10 minutes', 10], ['30 minutes', 30], ['1 heure', 60], ['6 heures', 360],
  ['1 jour', 1440], ['3 jours', 4320], ['7 jours', 10080], ['28 jours (maximum)', 40320]];

const mute = {
  data: commande('mute', 'Empêcher quelqu\'un de parler pendant un moment', P.ModerateMembers)
    .addUserOption(optMembre)
    .addIntegerOption((o) => o.setName('duree').setDescription('Durée du mute').setRequired(true)
      .addChoices(...DUREES.map(([name, value]) => ({ name, value }))))
    .addStringOption(optRaison),
  async executer(interaction) {
    const membre = membreCible(interaction);
    if (!membre.moderatable) throw tropHaut();
    const minutes = interaction.options.getInteger('duree');
    const duree = DUREES.find(([, m]) => m === minutes)[0];
    await interaction.deferReply();
    await membre.timeout(minutes * 60_000, raisonAudit(interaction));
    const id = await sanctionner(interaction.guild, membre.id, interaction.user.id, 'mute', raisonDe(interaction), `**Durée :** ${duree}`);
    await prevenir(membre.user, `🔇 Tu es mute sur **${interaction.guild.name}** (${duree}). Raison : ${raisonDe(interaction)}`);
    await annonce(interaction, 'mute', id, `<@${membre.id}> est mute (${duree}).\n**Raison :** ${raisonDe(interaction)}`);
  },
};

const unmute = {
  data: commande('unmute', 'Rendre la parole à quelqu\'un', P.ModerateMembers).addUserOption(optMembre).addStringOption(optRaison),
  async executer(interaction) {
    const membre = membreCible(interaction);
    if (!membre.isCommunicationDisabled()) throw new ErreurUtilisateur('❌ Cette personne n\'est pas mute.');
    if (!membre.moderatable) throw tropHaut();
    await interaction.deferReply();
    await membre.timeout(null, raisonAudit(interaction));
    await sanctionner(interaction.guild, membre.id, interaction.user.id, 'unmute', raisonDe(interaction));
    await interaction.editReply(`🔊 <@${membre.id}> peut de nouveau parler.`);
  },
};

const warn = {
  data: commande('warn', 'Donner un avertissement', P.ModerateMembers)
    .addUserOption(optMembre).addStringOption((o) => optRaison(o).setRequired(true)),
  async executer(interaction) {
    const membre = membreCible(interaction);
    await interaction.deferReply();
    const id = await sanctionner(interaction.guild, membre.id, interaction.user.id, 'warn', raisonDe(interaction));
    const total = lireTous("SELECT id FROM sanctions WHERE serveur = ? AND membre = ? AND type = 'warn'", interaction.guild.id, membre.id).length;
    await prevenir(membre.user, `⚠️ Avertissement sur **${interaction.guild.name}** : ${raisonDe(interaction)}`);
    await annonce(interaction, 'warn', id, `<@${membre.id}> a reçu un avertissement (${total} au total).\n**Raison :** ${raisonDe(interaction)}`);
  },
};

const unwarn = {
  data: commande('unwarn', 'Retirer un avertissement', P.ModerateMembers)
    .addIntegerOption((o) => o.setName('numero').setDescription('Numéro de la sanction (voir /historique)').setRequired(true).setMinValue(1)),
  async executer(interaction) {
    const numero = interaction.options.getInteger('numero');
    const { changes } = ecrire("DELETE FROM sanctions WHERE id = ? AND serveur = ? AND type = 'warn'", numero, interaction.guild.id);
    if (!changes) throw new ErreurUtilisateur(`❌ Aucun avertissement n°${numero}.`);
    await interaction.reply(`✅ Avertissement n°${numero} retiré.`);
  },
};

const historique = {
  data: commande('historique', 'Voir les sanctions de quelqu\'un', P.ModerateMembers).addUserOption(optMembre),
  async executer(interaction) {
    const cible = interaction.options.getUser('membre');
    const lignes = lireTous('SELECT * FROM sanctions WHERE serveur = ? AND membre = ? ORDER BY id DESC LIMIT 15', interaction.guild.id, cible.id);
    const texte = lignes.map((s) =>
      `**n°${s.id}** ${TYPES[s.type]} · <t:${Math.floor(s.cree_le / 1000)}:d> par <@${s.moderateur}>\n${tronquer(s.raison, 200)}`).join('\n\n');
    await interaction.reply(prive({
      embeds: [embed(COULEURS.bleu, `📋 Sanctions de ${cible.username}`, texte || 'Aucune sanction. 👍')],
    }));
  },
};

const clear = {
  data: commande('clear', 'Supprimer des messages dans ce salon', P.ManageMessages)
    .addIntegerOption((o) => o.setName('nombre').setDescription('Combien de messages (1 à 100)').setRequired(true).setMinValue(1).setMaxValue(100))
    .addUserOption((o) => o.setName('membre').setDescription('Seulement les messages de cette personne')),
  async executer(interaction) {
    const max = interaction.options.getInteger('nombre');
    const cible = interaction.options.getUser('membre');
    await interaction.deferReply(prive({}));
    let messages = await interaction.channel.messages.fetch({ limit: cible ? 100 : max });
    if (cible) messages = messages.filter((m) => m.author.id === cible.id).first(max);
    const supprimes = await interaction.channel.bulkDelete(messages, true);
    await interaction.editReply(supprimes.size
      ? `🧹 ${supprimes.size} message(s) supprimé(s).`
      : '❌ Rien à supprimer (Discord bloque les messages de plus de 14 jours).');
  },
};

const slowmode = {
  data: commande('slowmode', 'Limiter la vitesse des messages dans ce salon', P.ManageChannels)
    .addIntegerOption((o) => o.setName('secondes').setDescription('Secondes entre deux messages (0 = désactivé)').setRequired(true).setMinValue(0).setMaxValue(21600)),
  async executer(interaction) {
    const secondes = interaction.options.getInteger('secondes');
    await interaction.channel.setRateLimitPerUser(secondes, raisonAudit(interaction));
    await interaction.reply(secondes ? `🐢 Mode lent : 1 message toutes les ${secondes} s.` : '🐇 Mode lent désactivé.');
  },
};

export default [ban, unban, kick, mute, unmute, warn, unwarn, historique, clear, slowmode];
