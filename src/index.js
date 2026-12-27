import './env.js'; // doit rester en premier : charge le fichier .env
import { Client, Events, GatewayIntentBits as I, OAuth2Scopes, Partials } from 'discord.js';
import { ecrire } from './bdd.js';
import { commandes } from './commandes/index.js';
import { salonConfigure } from './config.js';
import { gererInteraction } from './interactions.js';
import { logArrivee, logDepart, logModification, logSuppression, logSuppressionMasse } from './journaux.js';
import { surJournalAudit } from './modules/antinuke.js';
import { controlerArrivee } from './modules/antiraid.js';
import { controlerMessage } from './modules/automod.js';
import { iaActive, iaDisponible } from './modules/ia.js';
import { donnerRoleAuto } from './modules/roles.js';
import { compterMessage, demarrerSessions, enregistrerSessions, suivreVocal } from './modules/stats.js';
import { deverrouiller, surChangementVocal, synchroniserVocaux } from './modules/vocal.js';
import { COULEURS, embed } from './outils.js';
import { demarrerAntiVeille, demarrerSite } from './web.js';

if (!process.env.DISCORD_TOKEN) {
  console.error('❌ DISCORD_TOKEN est vide. Copie .env.example en .env et colle le token de ton bot dedans.');
  process.exit(1);
}

const client = new Client({
  // MessageContent et GuildMembers doivent être activés sur le portail développeur (page Bot).
  intents: [I.Guilds, I.GuildMembers, I.GuildModeration, I.GuildMessages, I.MessageContent, I.GuildVoiceStates],
  partials: [Partials.Message, Partials.Channel, Partials.GuildMember],
  allowedMentions: { parse: [], repliedUser: false }, // le bot ne ping jamais @everyone par accident
});

/** Écoute un évènement ; une erreur est affichée mais n'arrête pas le bot. */
const sur = (evenement, action) => client.on(evenement, async (...args) => {
  try {
    await action(...args);
  } catch (erreur) {
    console.error(`Erreur (${evenement}) :`, erreur);
  }
});

const installerCommandes = (serveur) => serveur.commands.set([...commandes.values()]
  .filter((c) => c.data.name !== 'ia' || iaDisponible(serveur.id))
  .map((c) => c.data.toJSON()));

const lienInvitation = () => client.generateInvite({
  scopes: [OAuth2Scopes.Bot, OAuth2Scopes.ApplicationsCommands],
  permissions: [
    'ViewChannel', 'ViewAuditLog', 'SendMessages', 'EmbedLinks', 'AttachFiles', 'ReadMessageHistory', 'AddReactions',
    'ManageMessages', 'ManageChannels', 'ManageRoles', 'KickMembers', 'BanMembers', 'ModerateMembers', 'Connect', 'MoveMembers',
  ],
});

client.once(Events.ClientReady, async () => {
  console.log(`✅ Connecté : ${client.user.tag} (${client.guilds.cache.size} serveur(s), IA ${iaActive ? 'activée' : 'désactivée'})`);
  console.log(`🔗 Lien d'invitation : ${lienInvitation()}`);
  for (const serveur of client.guilds.cache.values()) {
    await installerCommandes(serveur).catch((e) => console.error(`Commandes non installées sur ${serveur.name} :`, e.message));
  }
  demarrerSessions(client);
  await synchroniserVocaux(client).catch((e) => console.error('Vocales :', e));
});

sur(Events.GuildCreate, installerCommandes);
sur(Events.InteractionCreate, gererInteraction);

sur(Events.MessageCreate, async (message) => {
  if (!message.inGuild() || message.author.bot || message.system) return;
  if (!await controlerMessage(message)) compterMessage(message);
});
sur(Events.MessageUpdate, async (ancien, nouveau) => {
  if (nouveau.partial || ancien.content === nouveau.content) return;
  if (!await controlerMessage(nouveau, { modifie: true })) await logModification(ancien, nouveau);
});
sur(Events.MessageDelete, logSuppression);
sur(Events.MessageBulkDelete, logSuppressionMasse);

sur(Events.GuildMemberAdd, async (membre) => {
  if (await controlerArrivee(membre)) return;
  await donnerRoleAuto(membre).catch((e) => console.error('Rôle automatique :', e.message));
  await logArrivee(membre);
  const salon = !membre.user.bot && salonConfigure(membre.guild, 'bienvenue');
  if (!salon) return;
  await salon.send({
    content: `<@${membre.id}>`,
    embeds: [embed(COULEURS.vert, `👋 Bienvenue ${membre.displayName} !`,
      `Tu es le membre n°${membre.guild.memberCount} de **${membre.guild.name}**.\nLis le règlement, choisis tes rôles et montre-nous tes jeux Roblox !`)
      .setThumbnail(membre.user.displayAvatarURL())],
    allowedMentions: { users: [membre.id] },
  });
});
sur(Events.GuildMemberRemove, logDepart);
sur(Events.GuildAuditLogEntryCreate, surJournalAudit);

sur(Events.VoiceStateUpdate, async (ancien, nouveau) => {
  suivreVocal(ancien, nouveau);
  await surChangementVocal(ancien, nouveau);
});
sur(Events.ChannelDelete, async (salon) => {
  ecrire('DELETE FROM tickets WHERE salon = ?', salon.id);
  ecrire('DELETE FROM salons_lock WHERE salon = ?', salon.id);
  await deverrouiller(salon.id);
});
client.on(Events.Error, (erreur) => console.error('Erreur Discord :', erreur.message));

// Le site du bot, affiché seulement si l'hébergeur (ou le .env) donne un port.
if (process.env.PORT) {
  demarrerSite(Number(process.env.PORT), () => (client.isReady()
    ? { enLigne: true, nom: client.user.username, serveurs: client.guilds.cache.size, invitation: lienInvitation() }
    : { enLigne: false }));
  // Render fournit RENDER_EXTERNAL_URL tout seul ; ailleurs, on peut remplir SITE_URL.
  const adresse = process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL;
  if (adresse && process.env.ANTI_VEILLE !== 'non') demarrerAntiVeille(adresse);
}

setInterval(enregistrerSessions, 5 * 60_000).unref();
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    enregistrerSessions();
    await client.destroy();
    process.exit(0);
  });
}

try {
  await client.login(process.env.DISCORD_TOKEN);
} catch (erreur) {
  if (erreur.code === 'TokenInvalid') console.error('❌ Le token est invalide. Refais « Reset Token » et recopie-le dans .env.');
  else if (/disallowed intents/i.test(erreur.message)) {
    console.error('❌ Active « Server Members Intent » et « Message Content Intent » sur le portail développeur (page Bot).');
  } else console.error('❌ Connexion impossible :', erreur.message);
  process.exit(1);
}
