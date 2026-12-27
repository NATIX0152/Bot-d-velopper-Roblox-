// Base de données SQLite (un simple fichier, rien à installer).
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { RACINE } from './env.js';

const chemin = process.env.BDD_CHEMIN || path.join(RACINE, 'data', 'bot.sqlite');
if (chemin !== ':memory:') mkdirSync(path.dirname(chemin), { recursive: true });

const bdd = new DatabaseSync(chemin);
bdd.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS config (
    serveur TEXT NOT NULL, cle TEXT NOT NULL, valeur TEXT NOT NULL,
    PRIMARY KEY (serveur, cle)
  );
  CREATE TABLE IF NOT EXISTS mots_interdits (
    serveur TEXT NOT NULL, mot TEXT NOT NULL, PRIMARY KEY (serveur, mot)
  );
  CREATE TABLE IF NOT EXISTS sites_autorises (
    serveur TEXT NOT NULL, domaine TEXT NOT NULL, PRIMARY KEY (serveur, domaine)
  );
  CREATE TABLE IF NOT EXISTS confiance (
    serveur TEXT NOT NULL, membre TEXT NOT NULL, PRIMARY KEY (serveur, membre)
  );
  CREATE TABLE IF NOT EXISTS sanctions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    serveur TEXT NOT NULL, membre TEXT NOT NULL, moderateur TEXT NOT NULL,
    type TEXT NOT NULL, raison TEXT NOT NULL, cree_le INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sanctions ON sanctions (serveur, membre);

  CREATE TABLE IF NOT EXISTS salons_lock (
    salon TEXT PRIMARY KEY, serveur TEXT NOT NULL, etat TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS vocaux_lock (
    salon TEXT PRIMARY KEY, serveur TEXT NOT NULL, proprietaire TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS vocaux_acces (
    salon TEXT NOT NULL, membre TEXT NOT NULL, PRIMARY KEY (salon, membre)
  );
  CREATE TABLE IF NOT EXISTS vocaux_demandes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    salon TEXT NOT NULL, membre TEXT NOT NULL, message TEXT,
    statut TEXT NOT NULL DEFAULT 'attente', traite_le INTEGER
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_demande_unique
    ON vocaux_demandes (salon, membre) WHERE statut = 'attente';

  CREATE TABLE IF NOT EXISTS activite (
    serveur TEXT NOT NULL, membre TEXT NOT NULL, jour TEXT NOT NULL,
    messages INTEGER NOT NULL DEFAULT 0, vocal_s INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (serveur, membre, jour)
  );

  CREATE TABLE IF NOT EXISTS projets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    serveur TEXT NOT NULL, nom TEXT NOT NULL COLLATE NOCASE, description TEXT NOT NULL,
    statut TEXT NOT NULL, avancement INTEGER NOT NULL DEFAULT 0, lien TEXT,
    createur TEXT NOT NULL, cree_le INTEGER NOT NULL,
    UNIQUE (serveur, nom)
  );
  CREATE TABLE IF NOT EXISTS projet_membres (
    projet INTEGER NOT NULL, membre TEXT NOT NULL, PRIMARY KEY (projet, membre)
  );
  CREATE TABLE IF NOT EXISTS bugs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    serveur TEXT NOT NULL, projet INTEGER, auteur TEXT NOT NULL,
    titre TEXT NOT NULL, description TEXT NOT NULL, etapes TEXT,
    statut TEXT NOT NULL DEFAULT 'ouvert', salon TEXT, message TEXT, cree_le INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS suggestions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    serveur TEXT NOT NULL, auteur TEXT NOT NULL, titre TEXT NOT NULL, description TEXT NOT NULL,
    statut TEXT NOT NULL DEFAULT 'attente', salon TEXT, message TEXT, cree_le INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS votes (
    suggestion INTEGER NOT NULL, membre TEXT NOT NULL, valeur INTEGER NOT NULL,
    PRIMARY KEY (suggestion, membre)
  );
  CREATE TABLE IF NOT EXISTS annonces (
    message TEXT PRIMARY KEY, serveur TEXT NOT NULL, auteur TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS tickets (
    salon TEXT PRIMARY KEY, serveur TEXT NOT NULL, membre TEXT NOT NULL, cree_le INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS ia_usage (
    serveur TEXT NOT NULL, membre TEXT NOT NULL, jour TEXT NOT NULL, nombre INTEGER NOT NULL,
    PRIMARY KEY (serveur, membre, jour)
  );
`);

const requetes = new Map();
function preparer(sql) {
  if (!requetes.has(sql)) requetes.set(sql, bdd.prepare(sql));
  return requetes.get(sql);
}

/** Première ligne trouvée, ou undefined. */
export const lireUn = (sql, ...params) => preparer(sql).get(...params);
/** Toutes les lignes trouvées. */
export const lireTous = (sql, ...params) => preparer(sql).all(...params);
/** Écriture : renvoie { changes, lastInsertRowid }. */
export const ecrire = (sql, ...params) => preparer(sql).run(...params);

/** Date du jour au format AAAA-MM-JJ (UTC), avec un décalage en jours possible. */
export function jour(decalage = 0) {
  return new Date(Date.now() + decalage * 86_400_000).toISOString().slice(0, 10);
}
