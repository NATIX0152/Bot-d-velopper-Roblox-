// Analyse de texte pure (aucun appel à Discord) : liens, arnaques, insultes.

// Sites officiels ou connus qui contiennent « roblox » dans leur nom.
const SITES_ROBLOX_SURS = [
  'roblox.com', 'rbxcdn.com', 'robloxlabs.com', 'roblox-ts.com', 'roblox.fandom.com',
  'robloxapi.github.io', 'ro.blox.com',
];

// Sites toujours acceptés par l'anti-lien. Un serveur peut en ajouter avec /config site-autoriser.
export const SITES_PAR_DEFAUT = [
  ...SITES_ROBLOX_SURS, 'github.com', 'luau.org', 'rojo.space', 'wally.run',
  'youtube.com', 'youtu.be', 'tenor.com', 'giphy.com',
  'discord.com', 'discordapp.com', 'discordapp.net',
];

// Lettres cyrilliques qui imitent des lettres latines (utilisées pour les faux sites).
const SOSIES = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', х: 'x', і: 'i', ӏ: 'l', у: 'y' };

const dansListe = (hote, liste) => liste.some((site) => hote === site || hote.endsWith(`.${site}`));

export function extraireLiens(texte) {
  const liens = [];
  for (const [brut] of texte.matchAll(/https?:\/\/[^\s<>()[\]"'`]+/gi)) {
    try {
      liens.push({ url: new URL(brut), brut });
    } catch { /* pas un vrai lien */ }
  }
  return liens;
}

/** Vrai si l'adresse imite Roblox sans être un site connu. */
export function estLienSuspect(url) {
  const hote = url.hostname.toLowerCase();
  if (/r[o0]bl[o0]x/i.test(url.username)) return true; // https://roblox.com@site-pirate.xyz
  if (dansListe(hote, SITES_ROBLOX_SURS)) return false;
  return /r[o0]b[l1i][o0]x|r[o0]bux/.test(hote.replaceAll('-', ''));
}

/** Même contrôle, sur le lien tel qu'il a été écrit (lettres sosies comprises). */
function lienTrompeur({ url, brut }) {
  if (estLienSuspect(url)) return true;
  const hoteEcrit = brut.replace(/^https?:\/\//i, '').split(/[/?#]/)[0].toLowerCase();
  const sansSosies = [...hoteEcrit].map((c) => SOSIES[c] ?? c).join('');
  return sansSosies !== hoteEcrit && /r[o0]b[l1i][o0]x|r[o0]bux/.test(sansSosies);
}

const COOKIE_ROBLOX = /_\|WARNING:-DO-NOT-SHARE-THIS[^\s]*/gi;

/** Cache les cookies de connexion Roblox pour ne jamais les recopier dans les logs. */
export const masquerCookies = (texte) => texte.replace(COOKIE_ROBLOX, '[cookie Roblox masqué]');
export const contientCookie = (texte) => texte.search(COOKIE_ROBLOX) !== -1;

export function contientArnaque(texte) {
  const liens = extraireLiens(texte);
  if (liens.some(lienTrompeur)) return true;
  const promesse = /(free|gratuits?|generat(o|eu)r|giveaway)\W+(de\W+)?robux|robux\W+(free|gratuits?|generat(o|eu)r|giveaway)/i;
  return promesse.test(texte) && liens.some(({ url }) => !dansListe(url.hostname.toLowerCase(), SITES_PAR_DEFAUT));
}

/** Codes d'invitation Discord présents dans le texte. */
export function extraireInvitations(texte) {
  const motif = /(?:discord\.gg|discord(?:app)?\.com\/invite)\/([\w-]+)/gi;
  return [...new Set([...texte.matchAll(motif)].map((m) => m[1]))];
}

/** Premier site non autorisé trouvé dans le texte (les invitations sont gérées à part). */
export function lienInterdit(texte, sitesAjoutes = []) {
  const autorises = [...SITES_PAR_DEFAUT, 'discord.gg', ...sitesAjoutes];
  return extraireLiens(texte).map(({ url }) => url.hostname.toLowerCase())
    .find((hote) => !dansListe(hote, autorises)) ?? null;
}

/** « https://www.Exemple.com/page » -> « exemple.com ». Renvoie null si ce n'est pas un site. */
export function nettoyerDomaine(texte) {
  const hote = texte.trim().toLowerCase().replace(/^https?:\/\//, '').split(/[/?#:]/)[0].replace(/^www\./, '');
  return /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(hote) ? hote : null;
}

// Liste de base. Un serveur peut ajouter ses mots avec /config mot-ajouter.
export const INSULTES = [
  'connard', 'conard', 'connasse', 'conasse', 'salope', 'salopard', 'pute', 'fdp', 'fils de pute', 'ntm',
  'nique ta mere', 'nique ta race', 'nique tes morts', 'encule', 'enculer', 'batard', 'trou du cul',
  'ta gueule', 'ferme ta gueule', 'grosse merde', 'sale merde', 'sous merde', 'va te faire foutre',
  'suce ma bite', 'pede', 'tapette', 'tarlouze', 'gouine', 'negre', 'negro', 'bougnoule',
  'bamboula', 'youpin', 'chinetoque', 'sale arabe', 'sale noir', 'sale juif', 'suicide toi',
  'fuck you', 'motherfucker', 'bitch', 'whore', 'slut', 'nigger', 'nigga', 'faggot', 'kys',
];

const CHIFFRES_LETTRES = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };

export const normaliser = (texte) =>
  texte.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[013457@$]/g, (c) => CHIFFRES_LETTRES[c]);

const motifs = new Map();
function motifPour(mot) {
  if (!motifs.has(mot)) {
    // « connard » attrape aussi « connaaard » et « c.o.n.n.a.r.d », mais pas un mot plus long.
    // Une lettre doublée doit rester doublée, sinon une insulte pourrait attraper un mot normal.
    const groupes = normaliser(mot).trim().replace(/[\s'-]+/g, ' ').match(/(.)\1*/gsu) ?? [];
    const corps = groupes.map((groupe) => {
      const [lettre] = groupe;
      if (lettre === ' ') return '[\\s\'-]+';
      const sure = lettre.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
      return `(?:${sure}[._*-]*){${[...groupe].length},}`;
    }).join('');
    motifs.set(mot, new RegExp(`(?<![\\p{L}\\p{N}])${corps}s*(?![\\p{L}\\p{N}])`, 'u'));
  }
  return motifs.get(mot);
}

/** Première insulte ou mot interdit trouvé, sinon null. */
export function trouverInsulte(texte, motsAjoutes = []) {
  const propre = normaliser(texte.replace(/https?:\/\/\S+/gi, ' '));
  return [...INSULTES, ...motsAjoutes].find((mot) => motifPour(mot).test(propre)) ?? null;
}
