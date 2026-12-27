import { creerMembre, creerServeur } from './faux.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { repondreMention } from '../src/modules/mention.js';
import { ErreurUtilisateur } from '../src/outils.js';

const serveur = creerServeur();
const bot = serveur.client.user;
const essayer = async (content, { ping = true, cite, ia = async (q) => `IA:${q}`, actif = true } = {}) => {
  const reponses = [];
  await repondreMention({
    content, guild: serveur, client: serveur.client, author: creerMembre(serveur).user,
    mentions: { has: () => ping }, reference: cite ? {} : null, fetchReference: async () => ({ content: cite }),
    channel: { sendTyping: async () => {}, send: async (t) => reponses.push(t) }, reply: async (t) => reponses.push(t),
  }, ia, () => actif);
  return reponses;
};

test('le bot répond quand on le ping, et seulement là', async () => {
  assert.deepEqual(await essayer(`<@${bot.id}> salut`), ['IA:salut']);
  assert.deepEqual(await essayer('salut', { ping: false }), []);
  assert.match((await essayer(`<@${bot.id}>`))[0], /Ping-moi/);
  assert.match((await essayer(`<@${bot.id}> salut`, { actif: false }))[0], /pas activée/);
});

test('il suit la discussion et explique les erreurs', async () => {
  assert.match((await essayer('et après ?', { cite: 'ancien message' }))[0], /ancien message[\s\S]*et après/);
  const ia = async () => { throw new ErreurUtilisateur('plus de crédit'); };
  assert.deepEqual(await essayer(`<@${bot.id}> salut`, { ia }), ['plus de crédit']);
});
