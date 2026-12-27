// Rôles : rôle automatique à l'arrivée et rôles de métier (panneau à boutons).
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { ecrireConfig, lireConfig, roleConfigure } from '../config.js';
import { ErreurUtilisateur, journaliser, embed, COULEURS, problemeRole, prive } from '../outils.js';

export const METIERS = {
  scripteur: { nom: 'Scripteur', emoji: '💻' },
  builder: { nom: 'Builder', emoji: '🧱' },
  modeleur: { nom: 'Modeleur 3D', emoji: '🗿' },
  ui: { nom: 'UI Designer', emoji: '🎨' },
  animateur: { nom: 'Animateur', emoji: '🎬' },
  son: { nom: 'Sound Designer', emoji: '🎵' },
  testeur: { nom: 'Testeur', emoji: '🧪' },
  ia: { nom: 'Prompteur IA', emoji: '🤖' },
};

export async function donnerRoleAuto(membre) {
  const id = roleConfigure(membre.guild.id, 'auto');
  const role = id && membre.guild.roles.cache.get(id);
  if (!role) return;
  const probleme = problemeRole(role);
  if (probleme) {
    await journaliser(membre.guild, embed(COULEURS.orange, '⚠️ Rôle automatique impossible', probleme));
    return;
  }
  await membre.roles.add(role, 'Rôle automatique');
}

/** Trouve ou crée les rôles de métier, puis renvoie les boutons du panneau. */
export async function preparerPanneauRoles(serveur) {
  for (const [cle, { nom }] of Object.entries(METIERS)) {
    const connu = serveur.roles.cache.get(lireConfig(serveur.id, `metier_${cle}`));
    const role = connu
      ?? serveur.roles.cache.find((r) => r.name.toLowerCase() === nom.toLowerCase() && !problemeRole(r))
      ?? await serveur.roles.create({ name: nom, permissions: [], mentionable: true, reason: 'Panneau des rôles' });
    const probleme = problemeRole(role);
    if (probleme) throw new ErreurUtilisateur(`❌ ${probleme}`);
    ecrireConfig(serveur.id, `metier_${cle}`, role.id);
  }
  const boutons = Object.entries(METIERS).map(([cle, { nom, emoji }]) =>
    new ButtonBuilder().setCustomId(`metier:${cle}`).setLabel(nom).setEmoji(emoji).setStyle(ButtonStyle.Secondary));
  return [
    new ActionRowBuilder().addComponents(boutons.slice(0, 4)),
    new ActionRowBuilder().addComponents(boutons.slice(4)),
  ];
}

export async function boutonMetier(interaction, cle) {
  const role = interaction.guild.roles.cache.get(lireConfig(interaction.guild.id, `metier_${cle}`));
  if (!role) return interaction.reply(prive('❌ Ce rôle n\'existe plus. Demande au staff de refaire `/panneau roles`.'));
  const probleme = problemeRole(role);
  if (probleme) return interaction.reply(prive(`❌ ${probleme}`));
  const { roles } = interaction.member;
  if (roles.cache.has(role.id)) {
    await roles.remove(role);
    return interaction.reply(prive(`➖ Rôle **${role.name}** retiré.`));
  }
  await roles.add(role);
  return interaction.reply(prive(`➕ Rôle **${role.name}** ajouté !`));
}

export async function boutonReglement(interaction) {
  const role = interaction.guild.roles.cache.get(roleConfigure(interaction.guild.id, 'membre'));
  const probleme = role ? problemeRole(role) : 'Le rôle Membre n\'est pas configuré. Préviens le staff.';
  if (probleme) return interaction.reply(prive(`❌ ${probleme}`));
  if (interaction.member.roles.cache.has(role.id)) return interaction.reply(prive('✅ Tu as déjà accepté le règlement.'));
  await interaction.member.roles.add(role, 'Règlement accepté');
  return interaction.reply(prive('✅ Merci, bienvenue sur le serveur !'));
}
