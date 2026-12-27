// /protections /config /panneau /roleall
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, LabelBuilder, ModalBuilder,
  PermissionFlagsBits as P, SlashCommandBuilder, TextInputBuilder, TextInputStyle,
} from 'discord.js';
import { ecrire } from '../bdd.js';
import {
  PROTECTIONS, ROLES, SALONS, ecrireConfig, estDeConfiance, lireConfig, motsInterdits, protectionActive,
  roleConfigure, sitesAutorises,
} from '../config.js';
import { arreterModeRaid, finDuRaid } from '../modules/antiraid.js';
import { nettoyerDomaine } from '../modules/detection.js';
import { preparerPanneauRoles } from '../modules/roles.js';
import { boutonOuvrir } from '../modules/tickets.js';
import { COULEURS, ErreurUtilisateur, embed, journaliser, problemeRole, prive, tronquer } from '../outils.js';

// ---------- /protections ----------

const BESOINS = {
  nuke: ['ViewAuditLog', 'ManageRoles', 'KickMembers'],
  raid: ['KickMembers', 'ModerateMembers'],
  spam: ['ManageMessages', 'ModerateMembers'],
  liens: ['ManageMessages'], invitations: ['ManageMessages'], insultes: ['ManageMessages'], arnaques: ['ManageMessages'],
};
const NOMS_PERMISSIONS = {
  ViewAuditLog: 'Voir les logs du serveur', ManageRoles: 'Gérer les rôles', KickMembers: 'Expulser des membres',
  ModerateMembers: 'Exclure temporairement', ManageMessages: 'Gérer les messages',
};

export function panneauProtections(serveur) {
  const actives = Object.keys(PROTECTIONS).filter((cle) => protectionActive(serveur.id, cle));
  const lignes = Object.entries(PROTECTIONS).map(([cle, { nom, description }]) => {
    const active = actives.includes(cle);
    const manque = active ? serveur.members.me.permissions.missing(BESOINS[cle]).map((p) => NOMS_PERMISSIONS[p]) : [];
    const raid = cle === 'raid' && finDuRaid(serveur.id);
    return `${active ? '🟢' : '🔴'} **${nom}** : ${active ? 'activé' : 'désactivé'}\n${description}`
      + (manque.length ? `\n⚠️ Il me manque : ${manque.join(', ')}` : '')
      + (raid ? `\n🚨 Raid en cours, blocage jusqu'à <t:${Math.floor(raid / 1000)}:t>` : '');
  });
  const boutons = Object.entries(PROTECTIONS).map(([cle, { nom }]) => {
    const active = actives.includes(cle);
    return new ButtonBuilder().setCustomId(`protection:${cle}:${active ? 'non' : 'oui'}`)
      .setLabel(`${active ? 'Désactiver' : 'Activer'} ${nom}`)
      .setStyle(active ? ButtonStyle.Danger : ButtonStyle.Success);
  });
  const rangees = [];
  while (boutons.length) rangees.push(new ActionRowBuilder().addComponents(boutons.splice(0, 3)));
  return {
    embeds: [embed(actives.length ? COULEURS.vert : COULEURS.rouge, `🛡️ Protections (${actives.length}/${Object.keys(PROTECTIONS).length} actives)`, lignes.join('\n\n'))],
    components: rangees,
  };
}

const protections = {
  data: new SlashCommandBuilder().setName('protections').setDescription('Voir, activer ou désactiver les protections du serveur')
    .setDefaultMemberPermissions(P.ManageGuild),
  executer: (interaction) => interaction.reply(prive(panneauProtections(interaction.guild))),
};

export async function boutonProtection(interaction, cle, valeur) {
  const { guild: serveur, member: membre } = interaction;
  if (!membre.permissions.has(P.ManageGuild)) return interaction.reply(prive('❌ Il faut la permission « Gérer le serveur ».'));
  // Sinon, un admin malveillant couperait l'anti-nuke juste avant d'attaquer.
  if (cle === 'nuke' && membre.id !== serveur.ownerId) {
    return interaction.reply(prive('❌ Seul le propriétaire du serveur peut changer l\'anti-nuke.'));
  }
  ecrireConfig(serveur.id, `protection_${cle}`, valeur);
  if (cle === 'raid' && valeur === 'non') arreterModeRaid(serveur.id);
  await interaction.update(panneauProtections(serveur));
  return journaliser(serveur, embed(valeur === 'oui' ? COULEURS.vert : COULEURS.rouge, '🛡️ Protection modifiée',
    `**${PROTECTIONS[cle].nom}** ${valeur === 'oui' ? 'activé' : 'désactivé'} par <@${membre.id}>`));
}

// ---------- /config ----------

const choix = (objet) => Object.entries(objet).map(([value, name]) => ({ name, value }));

const config = {
  data: new SlashCommandBuilder().setName('config').setDescription('Régler le bot').setDefaultMemberPermissions(P.ManageGuild)
    .addSubcommand((s) => s.setName('voir').setDescription('Voir tous les réglages'))
    .addSubcommand((s) => s.setName('salon').setDescription('Choisir le salon d\'une fonction')
      .addStringOption((o) => o.setName('fonction').setDescription('À quoi sert le salon').setRequired(true).addChoices(...choix(SALONS)))
      .addChannelOption((o) => o.setName('salon').setDescription('Le salon (une catégorie pour les tickets)').setRequired(true)
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildCategory)))
    .addSubcommand((s) => s.setName('role').setDescription('Choisir le rôle automatique, le rôle Membre ou le rôle Staff')
      .addStringOption((o) => o.setName('fonction').setDescription('À quoi sert le rôle').setRequired(true).addChoices(...choix(ROLES)))
      .addRoleOption((o) => o.setName('role').setDescription('Le rôle (laisse vide pour désactiver)')))
    .addSubcommand((s) => s.setName('mot-ajouter').setDescription('Interdire un mot')
      .addStringOption((o) => o.setName('mot').setDescription('Le mot').setRequired(true).setMinLength(2).setMaxLength(50)))
    .addSubcommand((s) => s.setName('mot-retirer').setDescription('Autoriser de nouveau un mot')
      .addStringOption((o) => o.setName('mot').setDescription('Le mot').setRequired(true)))
    .addSubcommand((s) => s.setName('site-autoriser').setDescription('Autoriser un site dans l\'anti-lien')
      .addStringOption((o) => o.setName('site').setDescription('Exemple : exemple.com').setRequired(true)))
    .addSubcommand((s) => s.setName('site-retirer').setDescription('Ne plus autoriser un site')
      .addStringOption((o) => o.setName('site').setDescription('Exemple : exemple.com').setRequired(true)))
    .addSubcommand((s) => s.setName('confiance').setDescription('Ajouter ou retirer quelqu\'un que l\'anti-nuke ignore (propriétaire)')
      .addUserOption((o) => o.setName('membre').setDescription('Une personne ou un bot').setRequired(true))),

  async executer(interaction) {
    const { guild: serveur, options } = interaction;
    const sous = options.getSubcommand();
    const site = () => {
      const domaine = nettoyerDomaine(options.getString('site'));
      if (!domaine) throw new ErreurUtilisateur('❌ Écris un site comme `exemple.com`.');
      return domaine;
    };

    if (sous === 'voir') {
      const salons = Object.entries(SALONS).map(([cle, nom]) => {
        const id = lireConfig(serveur.id, `salon_${cle}`);
        return `${nom} : ${id && serveur.channels.cache.has(id) ? `<#${id}>` : '*non réglé*'}`;
      });
      const roles = Object.entries(ROLES).map(([cle, nom]) => {
        const id = roleConfigure(serveur.id, cle);
        return `${nom} : ${id && serveur.roles.cache.has(id) ? `<@&${id}>` : '*non réglé*'}`;
      });
      const mots = motsInterdits(serveur.id).map((m) => `||${m}||`).join(', ') || '*aucun*';
      const sites = sitesAutorises(serveur.id).join(', ') || '*aucun*';
      return interaction.reply(prive({
        embeds: [embed(COULEURS.bleu, '⚙️ Réglages').addFields(
          { name: 'Salons', value: salons.join('\n') },
          { name: 'Rôles', value: roles.join('\n') },
          { name: 'Mots interdits ajoutés', value: tronquer(mots, 1024) },
          { name: 'Sites autorisés ajoutés', value: tronquer(sites, 1024) },
        ).setFooter({ text: 'Protections : /protections' })],
      }));
    }

    if (sous === 'salon') {
      const fonction = options.getString('fonction');
      const salon = options.getChannel('salon');
      const categorie = salon.type === ChannelType.GuildCategory;
      if ((fonction === 'tickets') !== categorie) {
        throw new ErreurUtilisateur(categorie ? '❌ Choisis un salon texte, pas une catégorie.' : '❌ Pour les tickets, choisis une catégorie.');
      }
      const manque = salon.permissionsFor(serveur.members.me).missing(categorie ? ['ViewChannel'] : ['ViewChannel', 'SendMessages', 'EmbedLinks']);
      if (manque.length) throw new ErreurUtilisateur(`❌ Je n'ai pas accès à ce salon (il me manque : ${manque.join(', ')}).`);
      ecrireConfig(serveur.id, `salon_${fonction}`, salon.id);
      return interaction.reply(prive(`✅ ${SALONS[fonction]} : <#${salon.id}>`));
    }

    if (sous === 'role') {
      const fonction = options.getString('fonction');
      const role = options.getRole('role');
      if (!role) {
        ecrire('DELETE FROM config WHERE serveur = ? AND cle = ?', serveur.id, `role_${fonction}`);
        return interaction.reply(prive(`✅ ${ROLES[fonction]} : désactivé.`));
      }
      const probleme = fonction === 'staff' ? null : problemeRole(role);
      if (probleme || role.id === serveur.id) throw new ErreurUtilisateur(`❌ ${probleme ?? 'Choisis un vrai rôle, pas @everyone.'}`);
      ecrireConfig(serveur.id, `role_${fonction}`, role.id);
      const suite = fonction === 'auto' ? '\nLes prochains arrivants l\'auront. Pour les membres déjà là : `/roleall`.' : '';
      return interaction.reply(prive(`✅ ${ROLES[fonction]} : <@&${role.id}>${suite}`));
    }

    if (sous === 'mot-ajouter' || sous === 'mot-retirer') {
      const mot = options.getString('mot').trim().toLowerCase();
      if (sous === 'mot-ajouter') {
        if (!/[\p{L}\p{N}]/u.test(mot)) throw new ErreurUtilisateur('❌ Écris un vrai mot.');
        ecrire('INSERT OR IGNORE INTO mots_interdits (serveur, mot) VALUES (?, ?)', serveur.id, mot);
        return interaction.reply(prive(`✅ ||${mot}|| est maintenant interdit.`));
      }
      const { changes } = ecrire('DELETE FROM mots_interdits WHERE serveur = ? AND mot = ?', serveur.id, mot);
      if (!changes) throw new ErreurUtilisateur('❌ Ce mot n\'est pas dans ta liste (voir `/config voir`).');
      return interaction.reply(prive(`✅ ||${mot}|| est de nouveau autorisé.`));
    }

    if (sous === 'site-autoriser') {
      const domaine = site();
      ecrire('INSERT OR IGNORE INTO sites_autorises (serveur, domaine) VALUES (?, ?)', serveur.id, domaine);
      return interaction.reply(prive(`✅ Les liens vers **${domaine}** sont autorisés.`));
    }
    if (sous === 'site-retirer') {
      const domaine = site();
      const { changes } = ecrire('DELETE FROM sites_autorises WHERE serveur = ? AND domaine = ?', serveur.id, domaine);
      if (!changes) throw new ErreurUtilisateur('❌ Ce site n\'est pas dans ta liste (voir `/config voir`).');
      return interaction.reply(prive(`✅ Les liens vers **${domaine}** ne sont plus autorisés.`));
    }

    // confiance
    if (interaction.user.id !== serveur.ownerId) throw new ErreurUtilisateur('❌ Seul le propriétaire du serveur peut faire ça.');
    const cible = options.getUser('membre');
    if (estDeConfiance(serveur.id, cible.id)) {
      ecrire('DELETE FROM confiance WHERE serveur = ? AND membre = ?', serveur.id, cible.id);
      return interaction.reply(prive(`✅ <@${cible.id}> est de nouveau surveillé par l'anti-nuke.`));
    }
    ecrire('INSERT INTO confiance (serveur, membre) VALUES (?, ?)', serveur.id, cible.id);
    return interaction.reply(prive(`✅ L'anti-nuke ignore maintenant <@${cible.id}>. Refais la commande pour annuler.`));
  },
};

// ---------- /panneau ----------

const REGLEMENT = `1. Respecte tout le monde : pas d'insultes ni de discrimination.
2. Pas de spam ni de publicité.
3. Pas d'arnaques, de « Robux gratuits » ni de cheats.
4. Ne vole pas le travail des autres : cite tes sources et dis quand tu as utilisé l'IA.
5. Poste dans les bons salons.
6. Écoute le staff.`;

const panneau = {
  data: new SlashCommandBuilder().setName('panneau').setDescription('Poster un panneau à boutons dans ce salon')
    .setDefaultMemberPermissions(P.ManageGuild)
    .addSubcommand((s) => s.setName('reglement').setDescription('Règlement avec bouton « J\'accepte »'))
    .addSubcommand((s) => s.setName('roles').setDescription('Choix des rôles : scripteur, builder…'))
    .addSubcommand((s) => s.setName('tickets').setDescription('Bouton pour ouvrir un ticket')),
  async executer(interaction) {
    const sous = interaction.options.getSubcommand();
    if (sous === 'reglement') {
      if (!roleConfigure(interaction.guild.id, 'membre')) {
        throw new ErreurUtilisateur('❌ Choisis d\'abord le rôle à donner : `/config role` puis « Membre ».');
      }
      return interaction.showModal(new ModalBuilder().setCustomId('reglement').setTitle('Règlement du serveur')
        .addLabelComponents(new LabelBuilder().setLabel('Texte du règlement').setTextInputComponent(
          new TextInputBuilder().setCustomId('texte').setStyle(TextInputStyle.Paragraph).setMaxLength(4000).setValue(REGLEMENT))));
    }
    await interaction.deferReply(prive({}));
    if (sous === 'roles') {
      const components = await preparerPanneauRoles(interaction.guild);
      await interaction.channel.send({
        embeds: [embed(COULEURS.bleu, '🎭 Choisis tes rôles', 'Clique sur ce que tu sais faire. Reclique pour enlever le rôle.')], components,
      });
    } else {
      await interaction.channel.send({
        embeds: [embed(COULEURS.bleu, '🎫 Besoin d\'aide ?', 'Ouvre un ticket : un salon privé sera créé avec le staff.')], components: [boutonOuvrir()],
      });
    }
    return interaction.editReply('✅ Panneau posté.');
  },
};

export async function modalReglement(interaction) {
  await interaction.deferReply(prive({}));
  await interaction.channel.send({
    embeds: [embed(COULEURS.bleu, '📜 Règlement', interaction.fields.getTextInputValue('texte'))],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('reglement:accepter').setLabel('J\'accepte').setEmoji('✅').setStyle(ButtonStyle.Success))],
  });
  await interaction.editReply('✅ Règlement posté.');
}

// ---------- /roleall ----------

const rolesEnCours = new Set();

const roleall = {
  data: new SlashCommandBuilder().setName('roleall').setDescription('Donner un rôle à tout le serveur')
    .setDefaultMemberPermissions(P.Administrator)
    .addRoleOption((o) => o.setName('role').setDescription('Le rôle').setRequired(true))
    .addStringOption((o) => o.setName('action').setDescription('Donner (par défaut) ou retirer')
      .addChoices({ name: 'Donner à tout le monde', value: 'donner' }, { name: 'Retirer à tout le monde', value: 'retirer' }))
    .addBooleanOption((o) => o.setName('bots').setDescription('Inclure aussi les bots (non par défaut)')),
  async executer(interaction) {
    const { guild: serveur, member: auteur, options } = interaction;
    const role = options.getRole('role');
    const retirer = options.getString('action') === 'retirer';
    const probleme = problemeRole(role);
    if (probleme) throw new ErreurUtilisateur(`❌ ${probleme}`);
    if (auteur.id !== serveur.ownerId && auteur.roles.highest.comparePositionTo(role) <= 0) {
      throw new ErreurUtilisateur('❌ Ce rôle est égal ou supérieur au tien.');
    }
    if (rolesEnCours.has(serveur.id)) throw new ErreurUtilisateur('⏳ Un /roleall est déjà en cours, attends qu\'il finisse.');

    rolesEnCours.add(serveur.id);
    try {
      await interaction.deferReply();
      const membres = await serveur.members.fetch();
      const cibles = [...membres.filter((m) => (options.getBoolean('bots') || !m.user.bot) && m.roles.cache.has(role.id) === retirer).values()];
      const verbe = retirer ? 'retiré' : 'donné';
      if (!cibles.length) return await interaction.editReply(`✅ Rien à faire : le rôle <@&${role.id}> est déjà ${verbe} partout.`);

      let faits = 0;
      let echecs = 0;
      let affichage = 0;
      for (const membre of cibles) {
        // discord.js respecte tout seul la limite de vitesse de Discord.
        await (retirer ? membre.roles.remove(role, `/roleall par ${interaction.user.tag}`) : membre.roles.add(role, `/roleall par ${interaction.user.tag}`))
          .then(() => { faits += 1; }, () => { echecs += 1; });
        if (Date.now() - affichage > 5_000) {
          affichage = Date.now();
          await interaction.editReply(`⏳ Rôle <@&${role.id}> : ${faits + echecs}/${cibles.length}…`).catch(() => {});
        }
      }
      const bilan = `✅ Rôle <@&${role.id}> ${verbe} : ${faits} membre(s)${echecs ? `, ${echecs} échec(s)` : ''}.`;
      // Discord refuse de modifier une réponse après 15 min : on poste alors un nouveau message.
      await interaction.editReply(bilan).catch(() => interaction.channel.send(bilan));
      return await journaliser(serveur, embed(COULEURS.bleu, '🎭 /roleall', `${bilan}\nPar <@${interaction.user.id}>`));
    } finally {
      rolesEnCours.delete(serveur.id);
    }
  },
};

export default [protections, config, panneau, roleall];
