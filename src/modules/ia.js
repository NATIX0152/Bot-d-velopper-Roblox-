// Assistant IA Roblox (optionnel : voir les lignes IA du .env).
import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import { ecrire, jour, lireUn } from '../bdd.js';
import { ErreurUtilisateur } from '../outils.js';

const CONSIGNES = `Tu es l'assistant d'un serveur Discord francophone où l'on crée des jeux Roblox, souvent avec l'aide de l'IA.
Tu aides sur Roblox Studio, le langage Luau, le game design, l'interface, l'optimisation et la publication.

Réponds en français, simplement : beaucoup de membres débutent. Va droit au but, la réponse est lue dans Discord.
Quand tu donnes un script, mets-le dans un bloc \`\`\`lua, dis où le placer dans l'explorateur (ServerScriptService, StarterPlayerScripts…) et s'il s'agit d'un Script, LocalScript ou ModuleScript.
Écris du Luau moderne (task.wait, game:GetService) et valide côté serveur tout ce qui vient d'un RemoteEvent.
N'aide pas à créer des cheats, des exploits ou des arnaques. Évite les tableaux Markdown, Discord ne les affiche pas.`;

const modele = process.env.IA_MODELE?.trim();
// Une seule clé suffit : Claude (ANTHROPIC_API_KEY) ou ChatGPT (OPENAI_API_KEY).
const cleClaude = process.env.ANTHROPIC_API_KEY?.trim();
const cleOpenAI = process.env.OPENAI_API_KEY?.trim();
const LIMITE = Math.max(1, Number.parseInt(process.env.IA_LIMITE_PAR_JOUR, 10) || 10);

// L'IA ne marche que sur UN serveur : sinon, n'importe qui pourrait inviter le bot ailleurs et dépenser ton crédit.
const serveurIA = process.env.IA_SERVEUR_ID?.trim();

export const iaActive = Boolean(modele && (cleClaude || cleOpenAI) && serveurIA);
export const iaDisponible = (serveurId) => iaActive && serveurId === serveurIA;
const OPTIONS = { timeout: 5 * 60_000, maxRetries: 1 };

/** Chaque fonction renvoie { texte, refus, coupe }. */
async function demanderClaude(question) {
  const client = new Anthropic({ apiKey: cleClaude, ...OPTIONS });
  const reponse = await client.beta.messages.create({
    model: modele,
    max_tokens: 16_000,
    system: CONSIGNES,
    output_config: { effort: 'medium' },
    messages: [{ role: 'user', content: question }],
    // Si le modèle décline à tort une question, l'API réessaie avec un autre modèle (indisponible sur les Haiku).
    ...(modele.includes('haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }),
  });
  return {
    texte: reponse.content.filter((bloc) => bloc.type === 'text').map((bloc) => bloc.text).join(''),
    refus: reponse.stop_reason === 'refusal',
    coupe: reponse.stop_reason === 'max_tokens',
  };
}

async function demanderOpenAI(question) {
  const client = new OpenAI({ apiKey: cleOpenAI, ...OPTIONS });
  const reponse = await client.chat.completions.create({
    model: modele,
    max_completion_tokens: 16_000,
    messages: [{ role: 'system', content: CONSIGNES }, { role: 'user', content: question }],
  });
  const [choix] = reponse.choices;
  return {
    texte: choix.message.content ?? '',
    refus: Boolean(choix.message.refusal) || choix.finish_reason === 'content_filter',
    coupe: choix.finish_reason === 'length',
  };
}

/** Réserve une question ; renvoie le nombre restant, ou null si la limite est atteinte. */
export function reserverQuestion(serveurId, membreId) {
  const deja = lireUn('SELECT nombre FROM ia_usage WHERE serveur = ? AND membre = ? AND jour = ?', serveurId, membreId, jour())?.nombre ?? 0;
  if (deja >= LIMITE) return null;
  ecrire(
    `INSERT INTO ia_usage (serveur, membre, jour, nombre) VALUES (?, ?, ?, 1)
     ON CONFLICT (serveur, membre, jour) DO UPDATE SET nombre = nombre + 1`, serveurId, membreId, jour());
  return LIMITE - deja - 1;
}

export const rendreQuestion = (serveurId, membreId) =>
  ecrire('UPDATE ia_usage SET nombre = nombre - 1 WHERE serveur = ? AND membre = ? AND jour = ? AND nombre > 0', serveurId, membreId, jour());

export async function demanderIA(question) {
  let reponse;
  try {
    reponse = await (cleClaude ? demanderClaude : demanderOpenAI)(question);
  } catch (erreur) {
    console.error('Assistant IA :', erreur.message);
    const { status, code } = erreur;
    if (status === 401) throw new ErreurUtilisateur('❌ La clé API de l\'assistant IA est invalide. Préviens un admin.');
    if (status === 404) throw new ErreurUtilisateur('❌ Le modèle indiqué dans IA_MODELE n\'existe pas. Préviens un admin.');
    if (code === 'insufficient_quota') throw new ErreurUtilisateur('💳 Il n\'y a plus de crédit sur le compte de l\'IA. Préviens un admin.');
    if (status === 429) throw new ErreurUtilisateur('⏳ L\'assistant IA est très demandé, réessaie dans une minute.');
    throw new ErreurUtilisateur('❌ L\'assistant IA ne répond pas pour le moment.');
  }
  if (reponse.refus) throw new ErreurUtilisateur('🚫 L\'assistant IA ne peut pas répondre à cette question.');
  const texte = reponse.texte.trim();
  if (!texte) throw new ErreurUtilisateur('❌ L\'assistant IA n\'a rien répondu. Reformule ta question.');
  return reponse.coupe ? `${texte}\n\n*(réponse coupée car trop longue)*` : texte;
}

/** Coupe une longue réponse en messages Discord sans casser les blocs de code. */
export function decouper(texte, max = 1900) {
  const morceaux = [];
  let actuel = '';
  let bloc = null; // ligne d'ouverture du bloc de code en cours
  const fermer = () => {
    if (actuel.trim()) morceaux.push(bloc ? `${actuel}\`\`\`` : actuel.trimEnd());
    actuel = bloc ? `${bloc}\n` : '';
  };
  for (const ligneEntiere of texte.split('\n')) {
    for (const ligne of ligneEntiere.match(/.{1,1500}/gsu) ?? ['']) {
      if (actuel.length + ligne.length + 1 > max) fermer();
      actuel += `${ligne}\n`;
      if (ligne.trimStart().startsWith('```')) bloc = bloc ? null : ligne.trim();
    }
  }
  bloc = null;
  fermer();
  return morceaux;
}
