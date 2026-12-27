import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  contientArnaque, contientCookie, estLienSuspect, extraireInvitations, lienInterdit, masquerCookies, nettoyerDomaine, trouverInsulte,
} from '../src/modules/detection.js';

test('les faux sites Roblox sont détectés', () => {
  for (const lien of [
    'https://roblox.com.fr-login.xyz/games', 'http://rob1ox.com', 'https://www.r0blox.com/login', 'https://free-robux.net',
    'https://roblox.com@pirate.xyz/', 'https://rоblox.com/login', 'https://ro-blox.gift',
  ]) assert.ok(contientArnaque(`regarde ${lien}`), lien);
  assert.ok(contientArnaque('Robux gratuits ici https://bit.ly/abc'));
});

test('les vrais liens et les phrases normales passent', () => {
  for (const texte of [
    'https://www.roblox.com/games/123/test', 'https://create.roblox.com/docs', 'https://devforum.roblox.com/t/1', 'https://roblox-ts.com',
    'https://github.com/Roblox/roact', 'comment gagner des Robux ?', 'les robux gratuits ça n\'existe pas', 'https://roblox.fandom.com/wiki',
  ]) assert.ok(!contientArnaque(texte), texte);
  assert.ok(!estLienSuspect(new URL('https://exemple.com')));
});

test('les cookies Roblox sont repérés et masqués', () => {
  const texte = 'tiens _|WARNING:-DO-NOT-SHARE-THIS.--Sharing-this|_ABCDEF123';
  assert.ok(contientCookie(texte));
  assert.ok(!masquerCookies(texte).includes('ABCDEF123'));
});

test('anti-lien : liste autorisée et ajouts', () => {
  assert.equal(lienInterdit('https://www.youtube.com/watch?v=1 https://github.com/a'), null);
  assert.equal(lienInterdit('va sur https://exemple.com/a'), 'exemple.com');
  assert.equal(lienInterdit('https://docs.exemple.com', ['exemple.com']), null);
  assert.equal(lienInterdit('https://pasgithub.com'), 'pasgithub.com');
  assert.equal(nettoyerDomaine('https://www.Exemple.com/page?x=1'), 'exemple.com');
  assert.equal(nettoyerDomaine('pas un site'), null);
});

test('invitations', () => {
  assert.deepEqual(extraireInvitations('discord.gg/abc et https://discord.com/invite/x-y'), ['abc', 'x-y']);
});

test('insultes, même déguisées', () => {
  for (const texte of ['espèce de connard', 'CONNAAARD', 'c.o.n.n.a.r.d', 'c0nnard !', 'sale fdp', 'enculés', 'ta  gueule', 'Pédé'])
    assert.ok(trouverInsulte(texte), texte);
});

test('les mots normaux ne sont pas pris pour des insultes', () => {
  for (const texte of [
    'le Niger est un pays', 'une dispute', 'computer', 'réputation', 'input event', 'pédale de frein', 'je suis en retard',
    'local n = 5 * 10', 'la députée', 'https://exemple.com/pute', 'put emphasis', 'Bonjour à tous',
  ]) assert.equal(trouverInsulte(texte), null, texte);
  assert.equal(trouverInsulte('un chaton', ['chat']), null);
  assert.equal(trouverInsulte('un Chat', ['chat']), 'chat');
});
