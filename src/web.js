// Petit serveur web : affiche le dossier « site » et donne l'état du bot.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { RACINE } from './env.js';

const DOSSIER = path.join(RACINE, 'site');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
};

export function demarrerSite(port, infosBot) {
  const site = createServer(async (requete, reponse) => {
    const envoyer = (code, type, corps) => {
      reponse.writeHead(code, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
      reponse.end(requete.method === 'HEAD' ? undefined : corps);
    };
    if (!['GET', 'HEAD'].includes(requete.method)) return envoyer(405, 'text/plain', 'Méthode refusée');
    try {
      const chemin = decodeURIComponent(new URL(requete.url, 'http://site').pathname);
      if (chemin === '/sante') return envoyer(200, 'text/plain', 'ok');
      if (chemin === '/api/bot') return envoyer(200, 'application/json', JSON.stringify(infosBot()));
      const fichier = path.join(DOSSIER, chemin === '/' ? 'index.html' : chemin);
      // Interdit de sortir du dossier « site » (le .env doit rester secret).
      if (!fichier.startsWith(DOSSIER + path.sep) || !TYPES[path.extname(fichier)]) throw new Error('introuvable');
      return envoyer(200, TYPES[path.extname(fichier)], await readFile(fichier));
    } catch {
      return envoyer(404, 'text/plain; charset=utf-8', 'Page introuvable');
    }
  });
  site.listen(port, '0.0.0.0', () => console.log(`🌐 Site affiché sur le port ${site.address().port}`));
  return site;
}

const INTERVALLE = 10 * 60_000; // Render met en veille après 15 minutes sans visite

/** Anti-veille : le bot visite son propre site pour que l'hébergeur ne l'endorme pas. */
export function demarrerAntiVeille(adresse, intervalle = INTERVALLE) {
  const url = new URL('/sante', adresse);
  console.log(`⏰ Anti-veille actif sur ${url.origin}`);
  return setInterval(async () => {
    try {
      const reponse = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (!reponse.ok) console.error(`Anti-veille : réponse ${reponse.status}`);
    } catch (erreur) {
      console.error('Anti-veille :', erreur.message);
    }
  }, intervalle).unref();
}
