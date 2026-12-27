import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { FICHIER, contenuSite } from '../scripts/generer-site.js';
import { demarrerAntiVeille, demarrerSite } from '../src/web.js';

// L'outil de test de Node plante parfois si le code testé affiche du texte.
console.log = () => {};

test('la liste des commandes du site est à jour (sinon : npm run site)', () => {
  assert.equal(readFileSync(FICHIER, 'utf8'), contenuSite());
});

test('le site s\'affiche et ne laisse pas lire les fichiers secrets', async () => {
  const site = demarrerSite(0, () => ({ enLigne: true, nom: 'Test' }));
  await new Promise((ok) => { site.once('listening', ok); });
  const url = `http://127.0.0.1:${site.address().port}`;
  try {
    const page = await fetch(url);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /<!DOCTYPE html>/i);
    assert.equal((await fetch(`${url}/commandes.js`)).status, 200);
    assert.equal((await fetch(`${url}/sante`)).status, 200);
    assert.equal((await (await fetch(`${url}/api/bot`)).json()).nom, 'Test');
    for (const chemin of ['/..%2f.env', '/..%2fpackage.json', '/%2e%2e/src/index.js', '/..%2fsrc%2findex.js', '/%', '/absent.html']) {
      assert.equal((await fetch(url + chemin)).status, 404, chemin);
    }
    assert.equal((await fetch(url, { method: 'POST' })).status, 405);
  } finally {
    site.close();
  }
});

test('l\'anti-veille visite bien le site régulièrement', async () => {
  const site = demarrerSite(0, () => ({}));
  await new Promise((ok) => { site.once('listening', ok); });
  let visites = 0;
  site.on('request', (r) => { if (r.url === '/sante') visites += 1; });
  const minuteur = demarrerAntiVeille(`http://127.0.0.1:${site.address().port}`, 20);
  await new Promise((ok) => { setTimeout(ok, 300); });
  clearInterval(minuteur);
  site.close();
  assert.ok(visites >= 2);
});
