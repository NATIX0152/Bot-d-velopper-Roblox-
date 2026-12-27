// Tickets de support : un salon privé par demande.
import {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ChannelType, PermissionFlagsBits as P,
} from 'discord.js';
import { ecrire, lireUn } from '../bdd.js';
import { roleConfigure, salonConfigure } from '../config.js';
import { COULEURS, embed, estStaff, journaliser, prive } from '../outils.js';
import { masquerCookies } from './detection.js';

const bouton = (id, label, emoji, style) => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(id).setLabel(label).setEmoji(emoji).setStyle(style));

export const boutonOuvrir = () => bouton('ticket:ouvrir', 'Ouvrir un ticket', '🎫', ButtonStyle.Primary);

async function ouvrir(interaction) {
  const { guild: serveur, user } = interaction;
  await interaction.deferReply(prive({}));
  const existant = lireUn('SELECT salon FROM tickets WHERE serveur = ? AND membre = ?', serveur.id, user.id);
  if (existant && serveur.channels.cache.has(existant.salon)) {
    return interaction.editReply(`🎫 Tu as déjà un ticket ouvert : <#${existant.salon}>`);
  }
  if (existant) ecrire('DELETE FROM tickets WHERE salon = ?', existant.salon);

  const acces = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks];
  const staff = serveur.roles.cache.get(roleConfigure(serveur.id, 'staff'));
  const salon = await serveur.channels.create({
    name: `ticket-${user.username}`,
    type: ChannelType.GuildText,
    parent: salonConfigure(serveur, 'tickets')?.id,
    permissionOverwrites: [
      { id: serveur.id, deny: [P.ViewChannel] },
      { id: user.id, allow: acces },
      { id: serveur.client.user.id, allow: acces },
      ...(staff ? [{ id: staff.id, allow: acces }] : []),
    ],
    reason: `Ticket de ${user.tag}`,
  });
  ecrire('INSERT INTO tickets (salon, serveur, membre, cree_le) VALUES (?, ?, ?, ?)', salon.id, serveur.id, user.id, Date.now());
  await salon.send({
    content: `<@${user.id}>${staff ? ` <@&${staff.id}>` : ''}`,
    embeds: [embed(COULEURS.bleu, '🎫 Ticket ouvert', 'Explique ton problème, le staff te répondra ici.')],
    components: [bouton('ticket:fermer', 'Fermer le ticket', '🔒', ButtonStyle.Danger)],
    allowedMentions: { users: [user.id], roles: staff ? [staff.id] : [] },
  });
  return interaction.editReply(`🎫 Ton ticket est ouvert : <#${salon.id}>`);
}

async function lireConversation(salon) {
  const messages = [];
  let avant;
  while (messages.length < 1000) {
    const page = await salon.messages.fetch({ limit: 100, before: avant });
    messages.push(...page.values());
    if (page.size < 100) break;
    avant = page.last().id;
  }
  return messages.reverse().map((m) => {
    const fichiers = m.attachments.map((f) => `[fichier : ${f.name}]`).join(' ');
    return `[${m.createdAt.toISOString().slice(0, 16).replace('T', ' ')}] ${m.author.tag} : ${masquerCookies(m.content)} ${fichiers}`.trim();
  }).join('\n');
}

async function fermer(interaction, ticket) {
  const { channel: salon, guild: serveur } = interaction;
  await interaction.update({ content: '🔒 Fermeture du ticket…', components: [] });
  const conversation = await lireConversation(salon);
  await journaliser(serveur, {
    embeds: [embed(COULEURS.gris, '🎫 Ticket fermé', `Ouvert par <@${ticket.membre}>, fermé par <@${interaction.user.id}>.`).setTimestamp()],
    files: [new AttachmentBuilder(Buffer.from(conversation || '(vide)'), { name: `${salon.name}.txt` })],
  });
  await salon.delete(`Ticket fermé par ${interaction.user.tag}`);
}

export async function boutonTicket(interaction, action) {
  if (action === 'ouvrir') return ouvrir(interaction);
  const ticket = lireUn('SELECT * FROM tickets WHERE salon = ?', interaction.channelId);
  if (!ticket) return interaction.reply(prive('❌ Ce salon n\'est pas un ticket.'));
  if (ticket.membre !== interaction.user.id && !estStaff(interaction.member)) {
    return interaction.reply(prive('❌ Seuls le staff et la personne qui a ouvert le ticket peuvent le fermer.'));
  }
  if (action === 'confirmer') return fermer(interaction, ticket);
  return interaction.reply(prive({
    content: 'Fermer ce ticket ? Le salon sera supprimé.',
    components: [bouton('ticket:confirmer', 'Oui, fermer', '🔒', ButtonStyle.Danger)],
  }));
}
