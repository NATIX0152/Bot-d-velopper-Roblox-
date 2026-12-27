import { creerInteraction, creerMembre, creerRole, creerSalon, creerServeur } from './faux.js';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { ChannelType } from 'discord.js';
import { commandes } from '../src/commandes/index.js';
import { gererInteraction } from '../src/interactions.js';
import { decouper, rendreQuestion, reserverQuestion } from '../src/modules/ia.js';
import { lirePlaceId } from '../src/modules/roblox.js';
import { donnerRoleAuto } from '../src/modules/roles.js';
import { compterMessage } from '../src/modules/stats.js';

let serveur, salon, membre, staff;
beforeEach(() => {
  serveur = creerServeur();
  salon = creerSalon(serveur, 'général', ChannelType.GuildText);
  membre = creerMembre(serveur);
  staff = creerMembre(serveur, { roles: [creerRole(serveur, 'Modo', { position: 10, permissions: ['ManageMessages'] })], permissions: ['ManageMessages', 'ManageGuild'] });
});
const lancer = async (qui, infos) => { const i = creerInteraction(qui, { salon, ...infos }); await gererInteraction(i); return i; };

test('toutes les commandes sont valides pour Discord', () => {
  for (const c of commandes.values()) assert.ok(c.data.toJSON().description);
  assert.ok(commandes.size <= 100);
});

test('rôle automatique : donné à l\'arrivée, rôle de staff refusé', async () => {
  const joueur = creerRole(serveur, 'Joueur');
  const admin = creerRole(serveur, 'Admin', { position: 5, permissions: ['Administrator'] });
  assert.match((await lancer(staff, { commande: 'config', sous: 'role', options: { fonction: 'auto', role: admin } })).texte, /dangereux/);
  await donnerRoleAuto(membre);
  assert.equal(membre.roles.cache.size, 0);
  await lancer(staff, { commande: 'config', sous: 'role', options: { fonction: 'auto', role: joueur } });
  await donnerRoleAuto(membre);
  assert.ok(membre.roles.cache.has(joueur.id));
});

test('/roleall donne puis retire le rôle, sans les bots', async () => {
  const joueur = creerRole(serveur, 'Joueur');
  const bot = creerMembre(serveur, { bot: true });
  const i = await lancer(serveur.proprietaire, { commande: 'roleall', options: { role: joueur } });
  assert.match(i.texte, /3 membre\(s\)/);
  assert.ok(membre.roles.cache.has(joueur.id) && !bot.roles.cache.has(joueur.id));
  await lancer(serveur.proprietaire, { commande: 'roleall', options: { role: joueur, action: 'retirer' } });
  assert.ok(!membre.roles.cache.has(joueur.id));
  const haut = creerRole(serveur, 'Haut', { position: 99 });
  assert.match((await lancer(serveur.proprietaire, { commande: 'roleall', options: { role: haut } })).texte, /au-dessus du mien/);
});

test('/warn, /historique, /unwarn et respect de la hiérarchie', async () => {
  const i = await lancer(staff, { commande: 'warn', options: { membre, raison: 'test' } });
  const numero = Number(i.texte.match(/Sanction n°(\d+)/)[1]);
  assert.match((await lancer(staff, { commande: 'historique', options: { membre } })).texte, /test/);
  await lancer(staff, { commande: 'unwarn', options: { numero } });
  assert.match((await lancer(staff, { commande: 'historique', options: { membre } })).texte, /Aucune sanction/);
  assert.match((await lancer(membre, { commande: 'warn', options: { membre: staff, raison: 'x' } })).texte, /égal ou supérieur/);
});

test('projet, bug et suggestion de bout en bout', async () => {
  await lancer(membre, { commande: 'projet', sous: 'creer', options: { nom: 'Obby IA', description: 'Un obby' } });
  assert.match((await lancer(membre, { commande: 'projet', sous: 'creer', options: { nom: 'obby ia', description: 'x' } })).texte, /existe déjà/);
  assert.match((await lancer(creerMembre(serveur), { commande: 'projet', sous: 'modifier', options: { projet: 'Obby IA', avancement: 50 } })).texte, /Seuls/);
  assert.match((await lancer(membre, { commande: 'projet', sous: 'modifier', options: { projet: 'Obby IA', avancement: 50, statut: 'test' } })).texte, /50 %/);

  const ouvert = await lancer(membre, { commande: 'bug', sous: 'signaler', options: { projet: 'Obby IA' } });
  const formulaire = ouvert.derniere.data?.custom_id ?? 'bug:1';
  await lancer(membre, { formulaire, champs: { titre: 'Chute infinie', description: 'On tombe' } });
  assert.match(JSON.stringify(salon.envoyes.at(-1).embeds[0]), /Chute infinie/);
  assert.match((await lancer(membre, { commande: 'bug', sous: 'liste' })).texte, /Chute infinie/);

  await lancer(membre, { formulaire: 'suggestion', champs: { titre: 'Mode nuit', description: 'Ajouter la nuit' } });
  const vote = salon.envoyes.at(-1).components[0].toJSON().components[0].custom_id;
  const label = (i) => i.derniere.components[0].toJSON().components[0].label;
  assert.equal(label(await lancer(membre, { bouton: vote })), '1');
  assert.equal(label(await lancer(staff, { bouton: vote })), '2');
  assert.equal(label(await lancer(membre, { bouton: vote })), '1', 'recliquer annule le vote');

  assert.match((await lancer(membre, { commande: 'projet', sous: 'supprimer', options: { projet: 'Obby IA' } })).texte, /supprimée/);
});

test('les commandes ne contournent pas les protections', async () => {
  const options = { titre: 'Jeu', description: 'super', lien: 'https://rob1ox.com/x' };
  assert.match((await lancer(membre, { commande: 'showcase', options })).texte, /faux site/);
  assert.match((await lancer(membre, { commande: 'recrutement', options: { poste: 'Builder', description: 'connard', remuneration: '0' } })).texte, /Refusé/);
  assert.equal(salon.envoyes.length, 0);
});

test('/stats membre et serveur', async () => {
  for (let n = 0; n < 3; n++) compterMessage({ guild: serveur, author: membre.user });
  assert.match((await lancer(membre, { commande: 'stats', sous: 'membre' })).texte, /3\\n\(3 en 7 jours\)/);
  assert.match((await lancer(staff, { commande: 'stats', sous: 'serveur' })).texte, new RegExp(`1\\. <@${membre.id}> · 3`));
});

test('/aide tient dans un message Discord', async () => {
  const i = await lancer(membre, { commande: 'aide' });
  assert.ok(i.derniere.embeds[0].toJSON().fields.every((f) => f.value.length > 0 && f.value.length <= 1024));
});

test('liens de jeux Roblox', () => {
  assert.equal(lirePlaceId('https://www.roblox.com/fr/games/123/mon-jeu'), '123');
  assert.equal(lirePlaceId('https://www.roblox.com/games/456'), '456');
  assert.equal(lirePlaceId('789'), '789');
  assert.equal(lirePlaceId('bonjour'), null);
});

test('IA : découpage des réponses et limite par jour', () => {
  const texte = `Intro\n\`\`\`lua\n${'print("bonjour")\n'.repeat(300)}\`\`\`\nFin`;
  const morceaux = decouper(texte);
  assert.ok(morceaux.length > 1);
  for (const m of morceaux) {
    assert.ok(m.length <= 2000);
    assert.equal((m.match(/```/g) ?? []).length % 2, 0, 'bloc de code fermé');
  }
  assert.equal(decouper('court').join(), 'court');
  for (let n = 9; n >= 0; n--) assert.equal(reserverQuestion('s', 'm'), n);
  assert.equal(reserverQuestion('s', 'm'), null);
  rendreQuestion('s', 'm');
  assert.equal(reserverQuestion('s', 'm'), 0);
});
