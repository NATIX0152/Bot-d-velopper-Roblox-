// Reçoit les commandes, boutons et formulaires, et gère les erreurs à un seul endroit.
import { boutons, commandes, formulaires } from './commandes/index.js';
import { ErreurUtilisateur, prive } from './outils.js';

function messageErreur(erreur) {
  if (erreur instanceof ErreurUtilisateur) return erreur.message;
  console.error(erreur);
  if (erreur.code === 50013 || erreur.code === 50001) {
    return '❌ Il me manque une permission. Vérifie mes permissions ici, et que mon rôle est assez haut dans la liste.';
  }
  return '❌ Une erreur est survenue. Réessaie, et préviens un admin si ça continue.';
}

export async function gererInteraction(interaction) {
  if (!interaction.inCachedGuild()) return;
  try {
    if (interaction.isAutocomplete()) {
      await commandes.get(interaction.commandName)?.autocompleter?.(interaction);
    } else if (interaction.isChatInputCommand()) {
      await commandes.get(interaction.commandName)?.executer(interaction, commandes);
    } else if (interaction.isButton() || interaction.isModalSubmit()) {
      const [nom, ...infos] = interaction.customId.split(':');
      await (interaction.isButton() ? boutons : formulaires)[nom]?.(interaction, ...infos);
    }
  } catch (erreur) {
    const texte = messageErreur(erreur);
    if (interaction.isAutocomplete()) return;
    let envoi;
    if (!interaction.deferred && !interaction.replied) envoi = interaction.reply(prive(texte));
    // Après un bouton, editReply remplacerait le message d'origine : on répond à part.
    else if (interaction.replied || interaction.isButton()) envoi = interaction.followUp(prive(texte));
    else envoi = interaction.editReply({ content: texte, embeds: [], components: [] });
    await envoi.catch((e) => console.error('Réponse impossible :', e.message));
  }
}
