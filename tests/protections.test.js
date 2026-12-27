import { creerInteraction, creerMembre, creerRole, creerSalon, creerServeur, nouvelId } from './faux.js';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { AuditLogEvent, ChannelType } from 'discord.js';
import { ecrireConfig, protectionActive } from '../src/config.js';
import { gererInteraction } from '../src/interactions.js';
import { surJournalAudit } from '../src/modules/antinuke.js';
import { arreterModeRaid, controlerArrivee, finDuRaid } from '../src/modules/antiraid.js';
import { controlerMessage } from '../src/modules/automod.js';

let serveur, salon, logs;
beforeEach(() => {
  serveur = creerServeur();
  salon = creerSalon(serveur, 'général', ChannelType.GuildText);
  logs = creerSalon(serveur, 'logs', ChannelType.GuildText);
  ecrireConfig(serveur.id, 'salon_logs', logs.id);
});
const message = (membre, content) => {
  const m = { id: nouvelId(), content, guild: serveur, member: membre, author: membre.user, channel: salon, channelId: salon.id, client: serveur.client, supprime: false };
  m.delete = async () => { m.supprime = true; };
  return m;
};
const envoyer = async (membre, texte) => { const m = message(membre, texte); await controlerMessage(m); return m; };
const regler = (cle, valeur) => ecrireConfig(serveur.id, `protection_${cle}`, valeur);

test('chaque protection de message agit, puis s\'arrête quand on la désactive', async () => {
  const cas = {
    insultes: 'gros connard', liens: 'https://exemple.com', invitations: 'discord.gg/autre', arnaques: 'https://rob1ox.com',
  };
  for (const [cle, texte] of Object.entries(cas)) {
    for (const autre of Object.keys(cas)) regler(autre, autre === cle ? 'oui' : 'non');
    assert.ok((await envoyer(creerMembre(serveur), texte)).supprime, `${cle} actif`);
    regler(cle, 'non');
    assert.ok(!(await envoyer(creerMembre(serveur), texte)).supprime, `${cle} désactivé`);
  }
});

test('invitation vers ce serveur autorisée, staff ignoré', async () => {
  assert.ok(!(await envoyer(creerMembre(serveur), 'https://discord.gg/nous')).supprime);
  assert.ok(!(await envoyer(creerMembre(serveur, { permissions: ['ManageMessages'] }), 'connard')).supprime);
});

test('3 messages interdits = mute 1 h', async () => {
  const m = creerMembre(serveur);
  for (let n = 0; n < 3; n++) await envoyer(m, 'connard');
  assert.deepEqual(m.actions, [['mute', 3_600_000]]);
});

test('spam : mute 5 min et messages supprimés', async () => {
  const m = creerMembre(serveur);
  const messages = [];
  for (let n = 0; n < 6; n++) messages.push(await envoyer(m, `msg ${n}`));
  assert.deepEqual(m.actions, [['mute', 300_000]]);
  assert.ok(messages.every((x) => x.supprime));
});

test('raid : la vague et les suivants sont bloqués, puis arrêt possible', async () => {
  const vague = Array.from({ length: 8 }, (_, n) => creerMembre(serveur, { ageJours: n % 2 ? 2 : 300 }));
  for (const m of vague) await controlerArrivee(m);
  assert.ok(finDuRaid(serveur.id));
  assert.ok(vague.every((m, n) => m.actions[0]?.[0] === (n % 2 ? 'kick' : 'mute')));
  const suivant = creerMembre(serveur, { ageJours: 1 });
  assert.equal(await controlerArrivee(suivant), true);
  arreterModeRaid(serveur.id);
  assert.equal(await controlerArrivee(creerMembre(serveur, { ageJours: 1 })), false);
});

const detruire = async (membre, fois, action = AuditLogEvent.ChannelDelete) => {
  for (let n = 0; n < fois; n++) await surJournalAudit({ action, executorId: membre.id }, serveur);
};

test('nuke : un admin perd ses rôles dangereux, garde les autres, le propriétaire est prévenu', async () => {
  const admin = creerRole(serveur, 'Admin', { position: 20, permissions: ['Administrator'] });
  const builder = creerRole(serveur, 'Builder');
  const traitre = creerMembre(serveur, { roles: [admin, builder] });
  await detruire(traitre, 4);
  assert.ok(traitre.roles.cache.has(admin.id));
  await detruire(traitre, 1);
  assert.deepEqual([...traitre.roles.cache.keys()], [builder.id]);
  assert.match(serveur.proprietaire.mp[0], /Anti-nuke/);
});

test('nuke : bot expulsé ; propriétaire et personnes de confiance ignorés ; désactivable', async () => {
  const bot = creerMembre(serveur, { bot: true });
  await detruire(bot, 5, AuditLogEvent.MemberBanAdd);
  assert.deepEqual(bot.actions, [['kick']]);

  await detruire(serveur.proprietaire, 10);
  assert.deepEqual(serveur.proprietaire.actions, []);

  const ami = creerMembre(serveur, { bot: true });
  await gererInteraction(creerInteraction(serveur.proprietaire, { commande: 'config', sous: 'confiance', options: { membre: ami } }));
  await detruire(ami, 10);
  assert.deepEqual(ami.actions, []);

  regler('nuke', 'non');
  const autre = creerMembre(serveur, { bot: true });
  await detruire(autre, 10);
  assert.deepEqual(autre.actions, []);
});

test('/protections montre l\'état et les boutons le changent', async () => {
  const admin = creerMembre(serveur, { permissions: ['ManageGuild'] });
  const i = creerInteraction(admin, { commande: 'protections' });
  await gererInteraction(i);
  assert.match(i.texte, /7\/7 actives/);
  assert.equal(i.derniere.components.flatMap((r) => r.toJSON().components).length, 7);

  const clic = creerInteraction(admin, { bouton: 'protection:liens:non' });
  await gererInteraction(clic);
  assert.equal(protectionActive(serveur.id, 'liens'), false);
  assert.match(clic.texte, /🔴 \*\*Anti-lien\*\* : désactivé/);

  await gererInteraction(creerInteraction(creerMembre(serveur), { bouton: 'protection:spam:non' }));
  assert.equal(protectionActive(serveur.id, 'spam'), true, 'un membre ne peut rien changer');
  await gererInteraction(creerInteraction(admin, { bouton: 'protection:nuke:non' }));
  assert.equal(protectionActive(serveur.id, 'nuke'), true, 'un admin ne peut pas couper l\'anti-nuke');
  await gererInteraction(creerInteraction(serveur.proprietaire, { bouton: 'protection:nuke:non' }));
  assert.equal(protectionActive(serveur.id, 'nuke'), false);
});
