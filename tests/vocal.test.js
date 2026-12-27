import { creerInteraction, creerMembre, creerSalon, creerServeur, deplacer, surVocal } from './faux.js';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { lireTous } from '../src/bdd.js';
import { gererInteraction } from '../src/interactions.js';
import { surChangementVocal, synchroniserVocaux, verrouDe } from '../src/modules/vocal.js';

surVocal(surChangementVocal);
let serveur, chef, intrus, vocale, autre;

const commande = async (membre, nom, options = {}) => {
  const i = creerInteraction(membre, { commande: nom, sous: 'vocale', options });
  await gererInteraction(i);
  return i;
};
const cliquer = async (membre, action, message = vocale.envoyes.at(-1)) => {
  const id = message.components[0].toJSON().components[0].custom_id.split(':')[2];
  const i = creerInteraction(membre, { bouton: `vocal:${action}:${id}`, salon: vocale });
  await gererInteraction(i);
  return i;
};
const demandes = () => vocale.envoyes.filter((m) => m.components);

beforeEach(async () => {
  serveur = creerServeur();
  vocale = creerSalon(serveur, 'Vocale 1');
  autre = creerSalon(serveur, 'Vocale 2');
  chef = creerMembre(serveur);
  intrus = creerMembre(serveur);
  await deplacer(chef, vocale.id);
  await commande(chef, 'lock');
});

test('entrer dans une vocale lock : déplacé ailleurs + demande dans le chat', async () => {
  await deplacer(intrus, vocale.id);
  assert.equal(intrus.voice.channelId, autre.id);
  assert.equal(demandes().length, 1);
  assert.match(demandes()[0].content, new RegExp(intrus.id));
  assert.deepEqual(demandes()[0].allowedMentions, { users: [chef.id] });
});

test('demande acceptée : la personne revient et n\'est plus éjectée', async () => {
  await deplacer(intrus, vocale.id);
  await cliquer(chef, 'accepter');
  assert.equal(intrus.voice.channelId, vocale.id);
  await deplacer(intrus, autre.id);
  await deplacer(intrus, vocale.id);
  assert.equal(intrus.voice.channelId, vocale.id);
  assert.equal(demandes().length, 1);
});

test('demande refusée : reste dehors, pas de nouvelle demande tout de suite', async () => {
  await deplacer(intrus, vocale.id);
  await cliquer(chef, 'refuser');
  assert.equal(intrus.voice.channelId, autre.id);
  await deplacer(intrus, vocale.id);
  assert.equal(intrus.voice.channelId, autre.id);
  assert.equal(demandes().length, 1);
});

test('entrer plusieurs fois n\'envoie qu\'une seule demande', async () => {
  for (let n = 0; n < 4; n++) await deplacer(intrus, vocale.id);
  assert.equal(demandes().length, 1);
  assert.equal(intrus.voice.channelId, autre.id);
});

test('un simple membre ne peut pas accepter, le staff oui', async () => {
  await deplacer(intrus, vocale.id);
  assert.match((await cliquer(intrus, 'accepter')).texte, /Seuls/);
  assert.equal(intrus.voice.channelId, autre.id);
  await cliquer(creerMembre(serveur, { permissions: ['MoveMembers'] }), 'accepter');
  assert.equal(intrus.voice.channelId, vocale.id);
  assert.match((await cliquer(chef, 'accepter')).texte, /plus valable/);
});

test('jamais envoyé dans une autre vocale lock, pleine ou AFK', async () => {
  const chef2 = creerMembre(serveur);
  await deplacer(chef2, autre.id);
  await commande(chef2, 'lock');
  const pleine = creerSalon(serveur, 'Pleine');
  pleine.userLimit = 1;
  await deplacer(creerMembre(serveur), pleine.id);
  serveur.afkChannelId = creerSalon(serveur, 'AFK').id;
  await deplacer(intrus, vocale.id);
  assert.equal(intrus.voice.channelId, null, 'aucune vocale libre : déconnecté');
  assert.equal(demandes().length, 1);
  assert.match((await cliquer(chef, 'accepter')).texte, /plus en vocal/);
  await deplacer(intrus, vocale.id);
  assert.equal(intrus.voice.channelId, vocale.id);
});

test('/unlock vocale rouvre et désactive les demandes', async () => {
  await deplacer(intrus, vocale.id);
  const message = demandes()[0];
  assert.match((await commande(intrus, 'unlock', { salon: vocale })).texte, /dans cette vocale/);
  await commande(chef, 'unlock');
  assert.equal(verrouDe(vocale.id), undefined);
  assert.deepEqual(vocale.modifies.get(message.id).components, []);
  await deplacer(intrus, vocale.id);
  assert.equal(intrus.voice.channelId, vocale.id);
});

test('le chef part : quelqu\'un d\'autre prend la main, puis vocale vide = unlock', async () => {
  await deplacer(intrus, vocale.id);
  await cliquer(chef, 'accepter');
  await deplacer(chef, autre.id);
  assert.equal(verrouDe(vocale.id).proprietaire, intrus.id);
  await deplacer(intrus, null);
  assert.equal(verrouDe(vocale.id), undefined);
  assert.equal(lireTous('SELECT * FROM vocaux_acces WHERE salon = ?', vocale.id).length, 0);
});

test('les bots ne sont pas éjectés', async () => {
  const musique = creerMembre(serveur, { bot: true });
  await deplacer(musique, vocale.id);
  assert.equal(musique.voice.channelId, vocale.id);
});

test('redémarrage : intrus entré pendant l\'arrêt éjecté, vocale supprimée oubliée', async () => {
  intrus.voice.channelId = vocale.id; // entré sans que le bot le voie
  const client = { guilds: { cache: new Map([[serveur.id, serveur]]) } };
  await synchroniserVocaux(client);
  assert.equal(intrus.voice.channelId, autre.id);
  assert.ok(verrouDe(vocale.id));
  serveur.channels.cache.delete(vocale.id);
  await synchroniserVocaux(client);
  assert.equal(verrouDe(vocale.id), undefined);
});

test('/lock vocale hors vocale ou déjà lock : message clair', async () => {
  assert.match((await commande(intrus, 'lock')).texte, /dans une vocale/);
  assert.match((await commande(chef, 'lock')).texte, /déjà lock/);
});
