// /lock et /unlock, pour les vocales et les salons texte.
import { ChannelType, OverwriteType, PermissionFlagsBits as P, SlashCommandBuilder } from 'discord.js';
import { ecrire, lireUn } from '../bdd.js';
import { deverrouiller, peutGerer, verrouDe, verrouiller } from '../modules/vocal.js';
import { COULEURS, ErreurUtilisateur, embed, estStaff, journaliser } from '../outils.js';

const optVocale = (o) => o.setName('salon').setDescription('Une autre vocale (staff seulement)').addChannelTypes(ChannelType.GuildVoice);

function vocaleVisee(interaction) {
  const { member: membre } = interaction;
  const choisie = interaction.options.getChannel('salon');
  if (choisie && choisie.id !== membre.voice.channelId && !estStaff(membre) && !membre.permissions.has(P.MoveMembers)) {
    throw new ErreurUtilisateur('❌ Tu dois être dans cette vocale pour faire ça.');
  }
  const salon = choisie ?? membre.voice.channel;
  if (!salon) throw new ErreurUtilisateur('❌ Va d\'abord dans une vocale.');
  return salon;
}

function verifierStaffSalon(interaction) {
  if (!interaction.member.permissionsIn(interaction.channel).has(P.ManageChannels)) {
    throw new ErreurUtilisateur('❌ Il faut la permission « Gérer les salons ».');
  }
  if (![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(interaction.channel.type)) {
    throw new ErreurUtilisateur('❌ Fais cette commande dans un salon texte classique.');
  }
}

const etatDe = (regle) => (regle?.allow.has(P.SendMessages) ? true : regle?.deny.has(P.SendMessages) ? false : null);

async function lockSalon(interaction) {
  verifierStaffSalon(interaction);
  const { channel: salon, guild: serveur } = interaction;
  if (lireUn('SELECT 1 FROM salons_lock WHERE salon = ?', salon.id)) throw new ErreurUtilisateur('🔒 Ce salon est déjà lock.');
  await interaction.deferReply();
  const regles = salon.permissionOverwrites.cache;
  const moi = serveur.members.me.id;

  // Les rôles non-staff autorisés à écrire dans ce salon doivent aussi être bloqués.
  const roles = regles.filter((r) => r.type === OverwriteType.Role && r.id !== serveur.id && r.allow.has(P.SendMessages)
    && !serveur.roles.cache.get(r.id)?.permissions.has(P.ManageMessages)
    && !serveur.members.me.roles.cache.has(r.id));
  // On retient l'état d'avant pour le remettre exactement avec /unlock.
  const avant = { tous: etatDe(regles.get(serveur.id)), roles: [...roles.keys()], moi: etatDe(regles.get(moi)) };
  ecrire('INSERT INTO salons_lock (salon, serveur, etat) VALUES (?, ?, ?)', salon.id, serveur.id, JSON.stringify(avant));
  try {
    await salon.permissionOverwrites.edit(moi, { SendMessages: true });
    for (const id of roles.keys()) await salon.permissionOverwrites.edit(id, { SendMessages: null });
    await salon.permissionOverwrites.edit(serveur.id, { SendMessages: false });
  } catch (erreur) {
    await restaurer(salon, avant).catch(() => {});
    ecrire('DELETE FROM salons_lock WHERE salon = ?', salon.id);
    throw erreur;
  }
  await interaction.editReply('🔒 Salon lock : seul le staff peut écrire.');
}

async function restaurer(salon, avant) {
  await salon.permissionOverwrites.edit(salon.guild.id, { SendMessages: avant.tous });
  for (const id of avant.roles) {
    if (salon.guild.roles.cache.has(id)) await salon.permissionOverwrites.edit(id, { SendMessages: true });
  }
  await salon.permissionOverwrites.edit(salon.guild.members.me.id, { SendMessages: avant.moi });
}

async function unlockSalon(interaction) {
  verifierStaffSalon(interaction);
  const ligne = lireUn('SELECT etat FROM salons_lock WHERE salon = ?', interaction.channelId);
  if (!ligne) throw new ErreurUtilisateur('🔓 Ce salon n\'est pas lock.');
  await interaction.deferReply();
  await restaurer(interaction.channel, JSON.parse(ligne.etat));
  ecrire('DELETE FROM salons_lock WHERE salon = ?', interaction.channelId);
  await interaction.editReply('🔓 Salon rouvert.');
}

const lock = {
  data: new SlashCommandBuilder().setName('lock').setDescription('Verrouiller une vocale ou un salon')
    .addSubcommand((s) => s.setName('vocale').setDescription('Lock ta vocale : il faudra demander l\'accès pour entrer').addChannelOption(optVocale))
    .addSubcommand((s) => s.setName('salon').setDescription('Empêcher les membres d\'écrire dans ce salon (staff)')),
  async executer(interaction) {
    if (interaction.options.getSubcommand() === 'salon') return lockSalon(interaction);
    const salon = vocaleVisee(interaction);
    const proprietaire = verrouiller(salon, interaction.member);
    await interaction.reply({
      content: `🔒 <#${salon.id}> est lock. Les demandes d'accès arriveront dans le chat de la vocale, <@${proprietaire}> et le staff peuvent y répondre.\nPour rouvrir : \`/unlock vocale\``,
      allowedMentions: { parse: [] },
    });
    return journaliser(interaction.guild, embed(COULEURS.gris, '🔒 Vocale lock', `<#${salon.id}> par <@${interaction.user.id}>`));
  },
};

const unlock = {
  data: new SlashCommandBuilder().setName('unlock').setDescription('Rouvrir une vocale ou un salon')
    .addSubcommand((s) => s.setName('vocale').setDescription('Rouvrir ta vocale').addChannelOption(optVocale))
    .addSubcommand((s) => s.setName('salon').setDescription('Laisser les membres écrire de nouveau (staff)')),
  async executer(interaction) {
    if (interaction.options.getSubcommand() === 'salon') return unlockSalon(interaction);
    const salon = vocaleVisee(interaction);
    const verrou = verrouDe(salon.id);
    if (!verrou) throw new ErreurUtilisateur('🔓 Cette vocale n\'est pas lock.');
    if (!peutGerer(interaction.member, verrou)) {
      throw new ErreurUtilisateur(`❌ Seuls <@${verrou.proprietaire}> et le staff peuvent la rouvrir.`);
    }
    await interaction.reply(`🔓 <#${salon.id}> est rouverte à tout le monde.`);
    return deverrouiller(salon.id, salon);
  },
};

export default [lock, unlock];
