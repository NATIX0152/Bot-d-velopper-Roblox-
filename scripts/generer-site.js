// Met à jour la liste des commandes du site à partir du vrai code : npm run site
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

process.env.BDD_CHEMIN = ':memory:';
// Fausses valeurs : /ia n'existe que si l'IA est réglée, et on veut toujours l'afficher sur le site.
process.env.ANTHROPIC_API_KEY = 'x';
process.env.IA_MODELE = 'x';
process.env.IA_SERVEUR_ID = 'x';

const { PermissionsBitField } = await import('discord.js');
const { RACINE } = await import('../src/env.js');
const { commandes } = await import('../src/commandes/index.js');
const { AIDE } = await import('../src/commandes/serveur.js');
const { PROTECTIONS } = await import('../src/config.js');

const SOUS_COMMANDE = 1;

export function contenuSite() {
  const liste = Object.entries(AIDE).map(([titre, noms]) => ({
    titre: titre.replace(/^\S+\s/, ''),
    commandes: noms.map((nom) => {
      const { description, options = [], default_member_permissions: permission } = commandes.get(nom).data.toJSON();
      return {
        nom, description,
        staff: Boolean(permission) && new PermissionsBitField(BigInt(permission)).bitfield !== 0n,
        sous: options.filter((o) => o.type === SOUS_COMMANDE).map((o) => ({ nom: o.name, description: o.description })),
      };
    }),
  }));
  return `// Fichier généré par « npm run site ». Ne pas modifier à la main.\nwindow.COMMANDES = ${JSON.stringify(liste, null, 1)};\nwindow.PROTECTIONS = ${JSON.stringify(Object.values(PROTECTIONS), null, 1)};\n`;
}

export const FICHIER = path.join(RACINE, 'site', 'commandes.js');

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(FICHIER, contenuSite());
  console.log('✅ site/commandes.js est à jour.');
}
