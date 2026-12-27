// Charge le fichier .env (s'il existe) avant tout le reste.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

try {
  process.loadEnvFile(path.join(RACINE, '.env'));
} catch (erreur) {
  // Pas de .env : normal chez un hébergeur qui fournit directement les variables.
  if (erreur.code !== 'ENOENT') throw erreur;
}
