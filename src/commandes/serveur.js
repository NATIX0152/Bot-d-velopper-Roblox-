// /stats /ia /aide
import { AttachmentBuilder, SlashCommandBuilder } from 'discord.js';
import { lireUn } from '../bdd.js';
import { decouper, demanderIA, iaActive, iaDisponible, rendreQuestion, reserverQuestion } from '../modules/ia.js';
import { enregistrerSessions, statsMembre, statsServeur } from '../modules/stats.js';
import { COULEURS, ErreurUtilisateur, dureeLisible, embed, nombre } from '../outils.js';

const stats = {
  data: new SlashCommandBuilder().setName('stats').setDescription('Voir les statistiques')
    .addSubcommand((s) => s.setName('serveur').setDescription('Statistiques du serveur'))
    .addSubcommand((s) => s.setName('membre').setDescription('Statistiques d\'une personne')
      .addUserOption((o) => o.setName('membre').setDescription('La personne (toi par défaut)'))),
  async executer(interaction) {
    const { guild: serveur, options } = interaction;
    enregistrerSessions(); // pour compter aussi les vocales en cours

    if (options.getSubcommand() === 'membre') {
      const cible = options.getUser('membre') ?? interaction.user;
      const membre = options.getUser('membre') ? options.getMember('membre') : interaction.member;
      const { total, semaine } = statsMembre(serveur.id, cible.id);
      const projets = lireUn(
        'SELECT COUNT(*) AS n FROM projet_membres m JOIN projets p ON p.id = m.projet WHERE p.serveur = ? AND m.membre = ?', serveur.id, cible.id).n;
      const bugs = lireUn('SELECT COUNT(*) AS n FROM bugs WHERE serveur = ? AND auteur = ?', serveur.id, cible.id).n;
      return interaction.reply({
        embeds: [embed(COULEURS.bleu, `📊 Stats de ${membre?.displayName ?? cible.username}`).setThumbnail(cible.displayAvatarURL()).addFields(
          { name: '💬 Messages', value: `${nombre(total.messages)}\n(${nombre(semaine.messages)} en 7 jours)`, inline: true },
          { name: '🎙️ Vocal', value: `${dureeLisible(total.vocal)}\n(${dureeLisible(semaine.vocal)} en 7 jours)`, inline: true },
          { name: '🎮 Projets', value: String(projets), inline: true },
          { name: '🐛 Bugs signalés', value: String(bugs), inline: true },
          { name: '📥 Arrivée', value: membre?.joinedTimestamp ? `<t:${Math.floor(membre.joinedTimestamp / 1000)}:D>` : 'Plus sur le serveur', inline: true },
          { name: '🎂 Compte créé', value: `<t:${Math.floor(cible.createdTimestamp / 1000)}:D>`, inline: true })],
      });
    }

    const { total, semaine, topMessages, topVocal } = statsServeur(serveur.id);
    const compter = (sql) => lireUn(sql, serveur.id).n;
    const classement = (lignes, format) => lignes.map((l, i) => `${i + 1}. <@${l.membre}> · ${format(l.valeur)}`).join('\n') || 'Personne pour l\'instant';
    return interaction.reply({
      embeds: [embed(COULEURS.bleu, `📊 Stats de ${serveur.name}`).setThumbnail(serveur.iconURL()).addFields(
        { name: '👥 Membres', value: nombre(serveur.memberCount), inline: true },
        { name: '🚀 Boosts', value: nombre(serveur.premiumSubscriptionCount ?? 0), inline: true },
        { name: '🗓️ Créé', value: `<t:${Math.floor(serveur.createdTimestamp / 1000)}:D>`, inline: true },
        { name: '💬 Messages', value: `${nombre(total.messages)}\n(${nombre(semaine.messages)} en 7 jours)`, inline: true },
        { name: '🎙️ Vocal', value: `${dureeLisible(total.vocal)}\n(${dureeLisible(semaine.vocal)} en 7 jours)`, inline: true },
        { name: '🎮 Projets', value: `${compter('SELECT COUNT(*) AS n FROM projets WHERE serveur = ?')}\n(${compter("SELECT COUNT(*) AS n FROM bugs WHERE serveur = ? AND statut IN ('ouvert', 'encours')")} bugs ouverts)`, inline: true },
        { name: '🏆 Top messages (7 jours)', value: classement(topMessages, nombre), inline: true },
        { name: '🏆 Top vocal (7 jours)', value: classement(topVocal, dureeLisible), inline: true },
      ).setFooter({ text: 'Compté depuis l\'arrivée du bot' })],
    });
  },
};

const EXTENSIONS_CODE = /\.(lua|luau|txt|json|md)$/i;

const ia = {
  data: new SlashCommandBuilder().setName('ia').setDescription('Demander de l\'aide à l\'IA sur Roblox Studio et Luau')
    .addStringOption((o) => o.setName('question').setDescription('Ta question').setRequired(true).setMaxLength(4000))
    .addAttachmentOption((o) => o.setName('fichier').setDescription('Ton script (.lua, .luau ou .txt)')),
  async executer(interaction) {
    const { options, guild: serveur, user } = interaction;
    if (!iaDisponible(serveur.id)) throw new ErreurUtilisateur('❌ L\'assistant IA n\'est pas activé sur ce serveur.');
    const fichier = options.getAttachment('fichier');
    if (fichier && (!EXTENSIONS_CODE.test(fichier.name) || fichier.size > 100_000)) {
      throw new ErreurUtilisateur('❌ Envoie un fichier .lua, .luau ou .txt de 100 Ko maximum.');
    }
    const restantes = reserverQuestion(serveur.id, user.id);
    if (restantes === null) throw new ErreurUtilisateur('⏳ Tu as utilisé toutes tes questions du jour. Reviens demain !');
    try {
      await interaction.deferReply();
      let question = options.getString('question');
      if (fichier) {
        const reponse = await fetch(fichier.url);
        if (!reponse.ok) throw new ErreurUtilisateur('❌ Je n\'ai pas pu lire ton fichier.');
        question += `\n\nFichier ${fichier.name} :\n${await reponse.text()}`;
      }
      const texte = await demanderIA(question);
      const morceaux = decouper(`> ${options.getString('question').slice(0, 200)}\n\n${texte}`);
      if (morceaux.length > 4) {
        return await interaction.editReply({
          content: `📄 La réponse est longue, la voici en fichier. (${restantes} question(s) restante(s) aujourd'hui)`,
          files: [new AttachmentBuilder(Buffer.from(texte), { name: 'reponse.md' })],
        });
      }
      await interaction.editReply(morceaux[0]);
      for (const morceau of morceaux.slice(1)) await interaction.followUp(morceau);
      return undefined;
    } catch (erreur) {
      rendreQuestion(serveur.id, user.id); // une question ratée n'est pas comptée
      throw erreur;
    }
  },
};

export const AIDE = {
  '🛡️ Modération': ['ban', 'unban', 'kick', 'mute', 'unmute', 'warn', 'unwarn', 'historique', 'clear', 'slowmode'],
  '🔒 Vocales et salons': ['lock', 'unlock'],
  '🎮 Roblox': ['projet', 'bug', 'suggestion', 'recrutement', 'showcase', 'jeu', 'ia'],
  '📊 Serveur': ['stats', 'aide'],
  '⚙️ Réglages': ['protections', 'config', 'panneau', 'roleall'],
};

const aide = {
  data: new SlashCommandBuilder().setName('aide').setDescription('Voir toutes les commandes'),
  async executer(interaction, commandes) {
    const champs = Object.entries(AIDE).map(([name, noms]) => ({
      name,
      value: noms.filter((nom) => commandes.has(nom) && (nom !== 'ia' || iaDisponible(interaction.guild.id))).map((nom) => `\`/${nom}\` ${commandes.get(nom).data.description}`).join('\n'),
    }));
    await interaction.reply({ embeds: [embed(COULEURS.bleu, '📖 Commandes').addFields(champs)] });
  },
};

export default [stats, ...(iaActive ? [ia] : []), aide];
