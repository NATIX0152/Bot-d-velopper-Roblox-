// Rassemble toutes les commandes et tous les boutons.
import { boutonMetier, boutonReglement } from '../modules/roles.js';
import { boutonTicket } from '../modules/tickets.js';
import { boutonVocal } from '../modules/vocal.js';
import moderation from './moderation.js';
import reglages, { boutonProtection, modalReglement } from './reglages.js';
import roblox, { boutonAnnonce, boutonVote, modalBug, modalSuggestion } from './roblox.js';
import serveur from './serveur.js';
import verrou from './verrou.js';

export const commandes = new Map(
  [...moderation, ...verrou, ...roblox, ...serveur, ...reglages].map((c) => [c.data.name, c]));

// Le début de l'identifiant d'un bouton ou d'un formulaire dit quelle fonction appeler.
export const boutons = {
  vocal: boutonVocal, ticket: boutonTicket, reglement: boutonReglement, metier: boutonMetier,
  vote: boutonVote, annonce: boutonAnnonce, protection: boutonProtection,
};
export const formulaires = { bug: modalBug, suggestion: modalSuggestion, reglement: modalReglement };
