// Quand on ping le bot (ou qu'on répond à un de ses messages), il répond avec l'IA.
import { ErreurUtilisateur, tronquer } from '../outils.js';
import { decouper, demanderIA, iaDisponible, rendreQuestion, reserverQuestion } from './ia.js';

export async function repondreMention(message, demander = demanderIA, disponible = iaDisponible) {
  const { client, guild: serveur, author: auteur } = message;
  if (!message.mentions.has(client.user, { ignoreEveryone: true, ignoreRoles: true })) return;
  if (!disponible(serveur.id)) {
    await message.reply('👋 Tape `/aide` pour voir mes commandes. (Mon IA n\'est pas activée ici.)');
    return;
  }
  const texte = message.content.replaceAll(new RegExp(`<@!?${client.user.id}>`, 'g'), '').trim();
  if (!texte) {
    await message.reply('👋 Salut ! Ping-moi avec ta question sur Roblox Studio, ou tape `/aide`.');
    return;
  }
  if (reserverQuestion(serveur.id, auteur.id) === null) {
    await message.reply('⏳ Tu as utilisé toutes tes questions du jour. Reviens demain !');
    return;
  }

  const ecrit = () => message.channel.sendTyping().catch(() => {});
  ecrit();
  const minuteur = setInterval(ecrit, 8_000); // garde « est en train d'écrire… » affiché
  try {
    // Si c'est une réponse à un message, on le donne à l'IA pour qu'elle suive la discussion.
    const cite = message.reference ? await message.fetchReference().catch(() => null) : null;
    const question = cite?.content
      ? `Message auquel je réponds :\n${tronquer(cite.content, 4000)}\n\nMon message :\n${texte}` : texte;
    const [premier, ...suite] = decouper(await demander(question));
    await message.reply(premier);
    for (const morceau of suite) await message.channel.send(morceau);
  } catch (erreur) {
    rendreQuestion(serveur.id, auteur.id); // une question ratée n'est pas comptée
    if (!(erreur instanceof ErreurUtilisateur)) throw erreur;
    await message.reply(erreur.message);
  } finally {
    clearInterval(minuteur);
  }
}
