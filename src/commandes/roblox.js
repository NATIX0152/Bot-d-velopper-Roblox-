// /projet /bug /suggestion /recrutement /showcase /jeu
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, LabelBuilder, ModalBuilder, SlashCommandBuilder,
  TextInputBuilder, TextInputStyle,
} from 'discord.js';
import { ecrire, lireTous, lireUn } from '../bdd.js';
import { salonConfigure } from '../config.js';
import { verifierTextes } from '../modules/automod.js';
import { infosJeu, lirePlaceId } from '../modules/roblox.js';
import { COULEURS, ErreurUtilisateur, embed, estStaff, nombre, prive, tronquer, verifierLien } from '../outils.js';

const choix = (objet) => Object.entries(objet).map(([value, name]) => ({ name, value }));
const optProjet = (o) => o.setName('projet').setDescription('Le projet').setAutocomplete(true);
const champ = (id, label, style, max, requis = true) => new LabelBuilder().setLabel(label).setTextInputComponent(
  new TextInputBuilder().setCustomId(id).setStyle(style).setMaxLength(max).setRequired(requis));

/** Poste dans le salon réglé avec /config, sinon dans le salon actuel. */
async function publier(interaction, type, contenu) {
  const salon = salonConfigure(interaction.guild, type) ?? interaction.channel;
  return salon.send(contenu);
}

// ---------- /projet ----------

const STATUTS_PROJET = {
  idee: '💡 Idée', developpement: '🛠️ En développement', test: '🧪 En test', publie: '🚀 Publié',
  pause: '⏸️ En pause', abandonne: '🗑️ Abandonné',
};

function trouverProjet(interaction, obligatoire = true) {
  const nom = interaction.options.getString('projet');
  if (!nom) {
    if (obligatoire) throw new ErreurUtilisateur('❌ Indique un projet.');
    return null;
  }
  const projet = lireUn('SELECT * FROM projets WHERE serveur = ? AND nom = ?', interaction.guild.id, nom.trim());
  if (!projet) throw new ErreurUtilisateur(`❌ Aucun projet « ${nom} ». Voir \`/projet liste\`.`);
  return projet;
}

const equipeDe = (projetId) => lireTous('SELECT membre FROM projet_membres WHERE projet = ?', projetId).map((l) => l.membre);
const peutModifier = (membre, projet) => projet.createur === membre.id || estStaff(membre);
function exigerModification(interaction, projet) {
  if (!peutModifier(interaction.member, projet)) throw new ErreurUtilisateur('❌ Seuls le créateur du projet et le staff peuvent faire ça.');
}

function ficheProjet(projet) {
  const pleins = Math.round(projet.avancement / 10);
  const bugs = lireUn("SELECT COUNT(*) AS n FROM bugs WHERE projet = ? AND statut IN ('ouvert', 'encours')", projet.id).n;
  const fiche = embed(COULEURS.bleu, `🎮 ${projet.nom}`, projet.description).addFields(
    { name: 'Statut', value: STATUTS_PROJET[projet.statut], inline: true },
    { name: 'Bugs ouverts', value: String(bugs), inline: true },
    { name: 'Avancement', value: `${'🟩'.repeat(pleins)}${'⬜'.repeat(10 - pleins)} ${projet.avancement} %` },
    { name: 'Équipe', value: tronquer(equipeDe(projet.id).map((id) => `<@${id}>`).join(' '), 1024) || 'Personne' },
  );
  if (projet.lien) fiche.setURL(projet.lien);
  return fiche;
}

const optAvancement = (o) => o.setName('avancement').setDescription('Avancement en %').setMinValue(0).setMaxValue(100);
const optStatut = (o) => o.setName('statut').setDescription('Statut du projet').addChoices(...choix(STATUTS_PROJET));
const optDescription = (o) => o.setName('description').setDescription('De quoi parle le jeu').setMaxLength(1500);
const optLien = (o) => o.setName('lien').setDescription('Lien du jeu Roblox').setMaxLength(300);

const projet = {
  data: new SlashCommandBuilder().setName('projet').setDescription('Suivre les jeux en création')
    .addSubcommand((s) => s.setName('creer').setDescription('Créer la fiche d\'un jeu')
      .addStringOption((o) => o.setName('nom').setDescription('Nom du jeu').setRequired(true).setMaxLength(80))
      .addStringOption((o) => optDescription(o).setRequired(true))
      .addStringOption(optStatut).addStringOption(optLien))
    .addSubcommand((s) => s.setName('voir').setDescription('Voir la fiche d\'un jeu').addStringOption((o) => optProjet(o).setRequired(true)))
    .addSubcommand((s) => s.setName('liste').setDescription('Voir tous les projets du serveur'))
    .addSubcommand((s) => s.setName('modifier').setDescription('Changer le statut, l\'avancement…')
      .addStringOption((o) => optProjet(o).setRequired(true))
      .addStringOption(optStatut).addIntegerOption(optAvancement).addStringOption(optDescription).addStringOption(optLien))
    .addSubcommand((s) => s.setName('equipe').setDescription('Ajouter ou retirer quelqu\'un de l\'équipe')
      .addStringOption((o) => optProjet(o).setRequired(true))
      .addUserOption((o) => o.setName('membre').setDescription('La personne').setRequired(true)))
    .addSubcommand((s) => s.setName('supprimer').setDescription('Supprimer la fiche d\'un jeu').addStringOption((o) => optProjet(o).setRequired(true))),
  autocompleter: completerProjet,
  async executer(interaction) {
    const { guild: serveur, options, user } = interaction;
    const sous = options.getSubcommand();

    if (sous === 'creer') {
      const nom = options.getString('nom').trim();
      const description = options.getString('description');
      const lien = verifierLien(options.getString('lien'));
      await verifierTextes(interaction, nom, description, lien);
      if (!nom) throw new ErreurUtilisateur('❌ Donne un nom au projet.');
      const { changes, lastInsertRowid } = ecrire(
        'INSERT OR IGNORE INTO projets (serveur, nom, description, statut, lien, createur, cree_le) VALUES (?, ?, ?, ?, ?, ?, ?)',
        serveur.id, nom, description, options.getString('statut') ?? 'idee', lien, user.id, Date.now());
      if (!changes) throw new ErreurUtilisateur(`❌ Un projet « ${nom} » existe déjà.`);
      ecrire('INSERT INTO projet_membres (projet, membre) VALUES (?, ?)', lastInsertRowid, user.id);
      return interaction.reply({ embeds: [ficheProjet(lireUn('SELECT * FROM projets WHERE id = ?', lastInsertRowid))] });
    }

    if (sous === 'liste') {
      const projets = lireTous('SELECT * FROM projets WHERE serveur = ? ORDER BY avancement DESC, nom LIMIT 40', serveur.id);
      const texte = projets.map((p) => `**${p.nom}** · ${STATUTS_PROJET[p.statut]} · ${p.avancement} %`).join('\n');
      return interaction.reply({ embeds: [embed(COULEURS.bleu, '🎮 Projets du serveur', texte || 'Aucun projet. Crée le premier avec `/projet creer` !')] });
    }

    const cible = trouverProjet(interaction);
    if (sous === 'voir') return interaction.reply({ embeds: [ficheProjet(cible)] });
    exigerModification(interaction, cible);

    if (sous === 'modifier') {
      const description = options.getString('description');
      const lien = verifierLien(options.getString('lien'));
      await verifierTextes(interaction, description, lien);
      const statut = options.getString('statut');
      const avancement = options.getInteger('avancement');
      if (description === null && lien === null && statut === null && avancement === null) {
        throw new ErreurUtilisateur('❌ Choisis au moins une chose à changer (statut, avancement…).');
      }
      ecrire('UPDATE projets SET description = ?, lien = ?, statut = ?, avancement = ? WHERE id = ?',
        description ?? cible.description, lien ?? cible.lien, statut ?? cible.statut, avancement ?? cible.avancement, cible.id);
      return interaction.reply({ embeds: [ficheProjet(lireUn('SELECT * FROM projets WHERE id = ?', cible.id))] });
    }

    if (sous === 'equipe') {
      const personne = options.getUser('membre');
      const { changes } = ecrire('DELETE FROM projet_membres WHERE projet = ? AND membre = ?', cible.id, personne.id);
      if (!changes) ecrire('INSERT INTO projet_membres (projet, membre) VALUES (?, ?)', cible.id, personne.id);
      return interaction.reply(changes
        ? `➖ <@${personne.id}> ne fait plus partie de **${cible.nom}**.`
        : `➕ <@${personne.id}> rejoint l'équipe de **${cible.nom}** !`);
    }

    ecrire('DELETE FROM projet_membres WHERE projet = ?', cible.id);
    ecrire('UPDATE bugs SET projet = NULL WHERE projet = ?', cible.id);
    ecrire('DELETE FROM projets WHERE id = ?', cible.id);
    return interaction.reply(`🗑️ La fiche de **${cible.nom}** est supprimée.`);
  },
};

async function completerProjet(interaction) {
  const debut = interaction.options.getFocused().toLowerCase();
  const noms = lireTous('SELECT nom FROM projets WHERE serveur = ? ORDER BY nom', interaction.guild.id).map((p) => p.nom);
  await interaction.respond(noms.filter((n) => n.toLowerCase().includes(debut)).slice(0, 25).map((n) => ({ name: n, value: n })));
}

// ---------- /bug ----------

const STATUTS_BUG = { ouvert: '🔴 Ouvert', encours: '🟠 En cours', corrige: '🟢 Corrigé', refuse: '⚪ Refusé' };
const COULEURS_BUG = { ouvert: COULEURS.rouge, encours: COULEURS.orange, corrige: COULEURS.vert, refuse: COULEURS.gris };

function ficheBug(b) {
  const jeu = b.projet && lireUn('SELECT nom FROM projets WHERE id = ?', b.projet)?.nom;
  const fiche = embed(COULEURS_BUG[b.statut], `🐛 Bug n°${b.id} : ${b.titre}`, b.description).addFields(
    { name: 'Statut', value: STATUTS_BUG[b.statut], inline: true },
    { name: 'Projet', value: jeu || 'Non précisé', inline: true },
    { name: 'Signalé par', value: `<@${b.auteur}>`, inline: true },
  );
  if (b.etapes) fiche.addFields({ name: 'Comment le reproduire', value: b.etapes });
  return fiche;
}

/** Met à jour le message d'origine d'un bug ou d'une suggestion, s'il existe encore. */
async function rafraichir(serveur, ligne, contenu) {
  const salon = serveur.channels.cache.get(ligne.salon);
  if (salon && ligne.message) await salon.messages.edit(ligne.message, contenu).catch(() => {});
}

const bug = {
  data: new SlashCommandBuilder().setName('bug').setDescription('Signaler et suivre les bugs')
    .addSubcommand((s) => s.setName('signaler').setDescription('Signaler un bug').addStringOption(optProjet))
    .addSubcommand((s) => s.setName('liste').setDescription('Voir les bugs non corrigés').addStringOption(optProjet))
    .addSubcommand((s) => s.setName('statut').setDescription('Changer le statut d\'un bug (équipe du projet ou staff)')
      .addIntegerOption((o) => o.setName('numero').setDescription('Numéro du bug').setRequired(true).setMinValue(1))
      .addStringOption((o) => o.setName('statut').setDescription('Nouveau statut').setRequired(true).addChoices(...choix(STATUTS_BUG)))),
  autocompleter: completerProjet,
  async executer(interaction) {
    const { guild: serveur, options } = interaction;
    const sous = options.getSubcommand();

    if (sous === 'signaler') {
      const jeu = trouverProjet(interaction, false);
      return interaction.showModal(new ModalBuilder().setCustomId(`bug:${jeu?.id ?? 0}`).setTitle('Signaler un bug').addLabelComponents(
        champ('titre', 'Le bug en quelques mots', TextInputStyle.Short, 100),
        champ('description', 'Que se passe-t-il ?', TextInputStyle.Paragraph, 1500),
        champ('etapes', 'Comment le reproduire ?', TextInputStyle.Paragraph, 1000, false)));
    }

    if (sous === 'liste') {
      const jeu = trouverProjet(interaction, false);
      const bugs = lireTous(
        `SELECT * FROM bugs WHERE serveur = ? AND statut IN ('ouvert', 'encours') AND (? = 0 OR projet = ?) ORDER BY id DESC LIMIT 25`,
        serveur.id, jeu?.id ?? 0, jeu?.id ?? 0);
      const texte = bugs.map((b) => `**n°${b.id}** ${STATUTS_BUG[b.statut]} · ${b.titre}`).join('\n');
      return interaction.reply({ embeds: [embed(COULEURS.orange, `🐛 Bugs à corriger${jeu ? ` : ${jeu.nom}` : ''}`, texte || 'Aucun bug en attente. 🎉')] });
    }

    const b = lireUn('SELECT * FROM bugs WHERE id = ? AND serveur = ?', options.getInteger('numero'), serveur.id);
    if (!b) throw new ErreurUtilisateur('❌ Ce bug n\'existe pas.');
    if (!estStaff(interaction.member) && !(b.projet && equipeDe(b.projet).includes(interaction.user.id))) {
      throw new ErreurUtilisateur('❌ Seuls l\'équipe du projet et le staff peuvent faire ça.');
    }
    b.statut = options.getString('statut');
    ecrire('UPDATE bugs SET statut = ? WHERE id = ?', b.statut, b.id);
    await interaction.reply(`🐛 Bug n°${b.id} (${b.titre}) : ${STATUTS_BUG[b.statut]}`);
    return rafraichir(serveur, b, { embeds: [ficheBug(b)] });
  },
};

export async function modalBug(interaction, projetId) {
  const [titre, description, etapes] = ['titre', 'description', 'etapes'].map((c) => interaction.fields.getTextInputValue(c));
  await interaction.deferReply(prive({}));
  await verifierTextes(interaction, titre, description, etapes);
  const projetExiste = lireUn('SELECT id FROM projets WHERE id = ? AND serveur = ?', Number(projetId), interaction.guild.id);
  const { lastInsertRowid: id } = ecrire(
    'INSERT INTO bugs (serveur, projet, auteur, titre, description, etapes, cree_le) VALUES (?, ?, ?, ?, ?, ?, ?)',
    interaction.guild.id, projetExiste?.id ?? null, interaction.user.id, titre, description, etapes || null, Date.now());
  const message = await publier(interaction, 'bugs', { embeds: [ficheBug(lireUn('SELECT * FROM bugs WHERE id = ?', id))] });
  ecrire('UPDATE bugs SET salon = ?, message = ? WHERE id = ?', message.channelId, message.id, id);
  await interaction.editReply(`✅ Bug n°${id} signalé, merci ! ${message.url}`);
}

// ---------- /suggestion ----------

const STATUTS_SUGGESTION = { attente: '⏳ En attente', acceptee: '✅ Acceptée', encours: '🛠️ En cours', faite: '🎉 Faite', refusee: '❌ Refusée' };

function ficheSuggestion(s) {
  const voix = (valeur) => lireUn('SELECT COUNT(*) AS n FROM votes WHERE suggestion = ? AND valeur = ?', s.id, valeur).n;
  const ouverte = ['attente', 'acceptee', 'encours'].includes(s.statut);
  const vote = (valeur, emoji, style) => new ButtonBuilder().setCustomId(`vote:${s.id}:${valeur}`)
    .setEmoji(emoji).setLabel(String(voix(valeur))).setStyle(style).setDisabled(!ouverte);
  return {
    embeds: [embed(s.statut === 'refusee' ? COULEURS.gris : COULEURS.bleu, `💡 Suggestion n°${s.id} : ${s.titre}`, s.description).addFields(
      { name: 'Statut', value: STATUTS_SUGGESTION[s.statut], inline: true },
      { name: 'Proposée par', value: `<@${s.auteur}>`, inline: true })],
    components: [new ActionRowBuilder().addComponents(vote(1, '👍', ButtonStyle.Success), vote(-1, '👎', ButtonStyle.Danger))],
  };
}

const suggestion = {
  data: new SlashCommandBuilder().setName('suggestion').setDescription('Proposer une idée et voter')
    .addSubcommand((s) => s.setName('creer').setDescription('Proposer une idée'))
    .addSubcommand((s) => s.setName('statut').setDescription('Changer le statut d\'une suggestion (staff)')
      .addIntegerOption((o) => o.setName('numero').setDescription('Numéro de la suggestion').setRequired(true).setMinValue(1))
      .addStringOption((o) => o.setName('statut').setDescription('Nouveau statut').setRequired(true).addChoices(...choix(STATUTS_SUGGESTION)))),
  async executer(interaction) {
    if (interaction.options.getSubcommand() === 'creer') {
      return interaction.showModal(new ModalBuilder().setCustomId('suggestion').setTitle('Proposer une idée').addLabelComponents(
        champ('titre', 'Ton idée en quelques mots', TextInputStyle.Short, 100),
        champ('description', 'Explique ton idée', TextInputStyle.Paragraph, 2000)));
    }
    if (!estStaff(interaction.member)) throw new ErreurUtilisateur('❌ Réservé au staff.');
    const s = lireUn('SELECT * FROM suggestions WHERE id = ? AND serveur = ?', interaction.options.getInteger('numero'), interaction.guild.id);
    if (!s) throw new ErreurUtilisateur('❌ Cette suggestion n\'existe pas.');
    s.statut = interaction.options.getString('statut');
    ecrire('UPDATE suggestions SET statut = ? WHERE id = ?', s.statut, s.id);
    await interaction.reply(`💡 Suggestion n°${s.id} (${s.titre}) : ${STATUTS_SUGGESTION[s.statut]}`);
    return rafraichir(interaction.guild, s, ficheSuggestion(s));
  },
};

export async function modalSuggestion(interaction) {
  const [titre, description] = ['titre', 'description'].map((c) => interaction.fields.getTextInputValue(c));
  await interaction.deferReply(prive({}));
  await verifierTextes(interaction, titre, description);
  const { lastInsertRowid: id } = ecrire(
    'INSERT INTO suggestions (serveur, auteur, titre, description, cree_le) VALUES (?, ?, ?, ?, ?)',
    interaction.guild.id, interaction.user.id, titre, description, Date.now());
  const message = await publier(interaction, 'suggestions', ficheSuggestion(lireUn('SELECT * FROM suggestions WHERE id = ?', id)));
  ecrire('UPDATE suggestions SET salon = ?, message = ? WHERE id = ?', message.channelId, message.id, id);
  await interaction.editReply(`✅ Suggestion n°${id} envoyée ! ${message.url}`);
}

export async function boutonVote(interaction, id, valeur) {
  const s = lireUn('SELECT * FROM suggestions WHERE id = ? AND serveur = ?', Number(id), interaction.guild.id);
  if (!s) return interaction.reply(prive('❌ Cette suggestion n\'existe plus.'));
  // Recliquer sur le même vote l'annule.
  const { changes } = ecrire('DELETE FROM votes WHERE suggestion = ? AND membre = ? AND valeur = ?', s.id, interaction.user.id, Number(valeur));
  if (!changes) ecrire('INSERT OR REPLACE INTO votes (suggestion, membre, valeur) VALUES (?, ?, ?)', s.id, interaction.user.id, Number(valeur));
  return interaction.update(ficheSuggestion(s));
}

// ---------- /recrutement et /showcase ----------

const boutonRetirer = () => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId('annonce:retirer').setLabel('Retirer (auteur ou staff)').setStyle(ButtonStyle.Secondary));

async function publierAnnonce(interaction, type, contenu) {
  const message = await publier(interaction, type, { ...contenu, components: [boutonRetirer()] });
  ecrire('INSERT INTO annonces (message, serveur, auteur) VALUES (?, ?, ?)', message.id, interaction.guild.id, interaction.user.id);
  await interaction.editReply(`✅ C'est publié ! ${message.url}`);
  return message;
}

export async function boutonAnnonce(interaction) {
  const annonce = lireUn('SELECT * FROM annonces WHERE message = ?', interaction.message.id);
  if (annonce?.auteur !== interaction.user.id && !estStaff(interaction.member)) {
    return interaction.reply(prive('❌ Seuls l\'auteur et le staff peuvent la retirer.'));
  }
  await interaction.deferUpdate();
  await interaction.message.delete();
  return ecrire('DELETE FROM annonces WHERE message = ?', interaction.message.id);
}

const recrutement = {
  data: new SlashCommandBuilder().setName('recrutement').setDescription('Chercher quelqu\'un pour ton jeu')
    .addStringOption((o) => o.setName('poste').setDescription('Qui cherches-tu ?').setRequired(true)
      .addChoices(...['Scripteur', 'Builder', 'Modeleur 3D', 'UI Designer', 'Animateur', 'Sound Designer', 'Testeur', 'Prompteur IA', 'Autre'].map((p) => ({ name: p, value: p }))))
    .addStringOption((o) => o.setName('description').setDescription('Ton projet et ce que tu demandes').setRequired(true).setMaxLength(1500))
    .addStringOption((o) => o.setName('remuneration').setDescription('Bénévole, 5000 Robux, 10 % des revenus…').setRequired(true).setMaxLength(100)),
  async executer(interaction) {
    const [poste, description, remuneration] = ['poste', 'description', 'remuneration'].map((c) => interaction.options.getString(c));
    await interaction.deferReply(prive({}));
    await verifierTextes(interaction, description, remuneration);
    await publierAnnonce(interaction, 'recrutement', {
      embeds: [embed(COULEURS.vert, `📢 On recrute : ${poste}`, description).addFields(
        { name: 'Rémunération', value: remuneration, inline: true },
        { name: 'Contact', value: `<@${interaction.user.id}>`, inline: true })],
    });
  },
};

const showcase = {
  data: new SlashCommandBuilder().setName('showcase').setDescription('Montrer ton jeu ou ta création')
    .addStringOption((o) => o.setName('titre').setDescription('Nom de ta création').setRequired(true).setMaxLength(100))
    .addStringOption((o) => o.setName('description').setDescription('Présente-la').setRequired(true).setMaxLength(1500))
    .addAttachmentOption((o) => o.setName('image').setDescription('Une image'))
    .addStringOption(optLien)
    .addStringOption((o) => o.setName('ia').setDescription('Les outils IA que tu as utilisés').setMaxLength(200)),
  async executer(interaction) {
    const { options } = interaction;
    const [titre, description, ia] = ['titre', 'description', 'ia'].map((c) => options.getString(c));
    const lien = verifierLien(options.getString('lien'));
    const image = options.getAttachment('image');
    if (image && !image.contentType?.startsWith('image/')) throw new ErreurUtilisateur('❌ Le fichier doit être une image.');
    if (image && image.size > 10 * 1024 * 1024) throw new ErreurUtilisateur('❌ Image trop lourde (10 Mo maximum).');
    await interaction.deferReply(prive({}));
    await verifierTextes(interaction, titre, description, ia, lien);

    const fiche = embed(COULEURS.orange, `✨ ${titre}`, description).addFields({ name: 'Par', value: `<@${interaction.user.id}>`, inline: true });
    if (ia) fiche.addFields({ name: 'Outils IA', value: ia, inline: true });
    if (lien) fiche.addFields({ name: 'Lien', value: lien });
    const files = [];
    if (image) {
      // On renvoie l'image avec le message, sinon son lien expire.
      const nom = `image.${image.contentType.split('/')[1].replace(/[^a-z0-9]/gi, '')}`;
      files.push({ attachment: image.url, name: nom });
      fiche.setImage(`attachment://${nom}`);
    }
    const message = await publierAnnonce(interaction, 'showcase', { embeds: [fiche], files });
    await message.react('⭐').catch(() => {});
  },
};

// ---------- /jeu ----------

const jeu = {
  data: new SlashCommandBuilder().setName('jeu').setDescription('Voir les stats d\'un jeu Roblox')
    .addStringOption((o) => o.setName('lien').setDescription('Lien du jeu, ou son identifiant').setRequired(true)),
  async executer(interaction) {
    const placeId = lirePlaceId(interaction.options.getString('lien'));
    if (!placeId) throw new ErreurUtilisateur('❌ Donne un lien comme `https://www.roblox.com/games/123456/nom-du-jeu`.');
    await interaction.deferReply();
    const infos = await infosJeu(placeId);
    if (!infos) throw new ErreurUtilisateur('❌ Jeu introuvable (il est peut-être privé).');
    const fiche = embed(COULEURS.bleu, infos.nom, tronquer(infos.description, 300)).setURL(infos.lien).addFields(
      { name: '🟢 En ligne', value: nombre(infos.enLigne), inline: true },
      { name: '👣 Visites', value: nombre(infos.visites), inline: true },
      { name: '⭐ Favoris', value: nombre(infos.favoris), inline: true },
      { name: '👍 Likes', value: infos.appreciation === null ? 'Aucun vote' : `${nombre(infos.likes)} (${infos.appreciation} %)`, inline: true },
      { name: '👥 Joueurs max', value: nombre(infos.joueursMax), inline: true },
      { name: '🛠️ Créateur', value: infos.createur, inline: true });
    if (infos.misAJour) fiche.addFields({ name: '🔄 Mis à jour', value: `<t:${infos.misAJour}:R>`, inline: true });
    if (infos.icone) fiche.setThumbnail(infos.icone);
    await interaction.editReply({ embeds: [fiche] });
  },
};

export default [projet, bug, suggestion, recrutement, showcase, jeu];
