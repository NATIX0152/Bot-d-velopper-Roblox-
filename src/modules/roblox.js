// Infos publiques d'un jeu Roblox (aucune clé nécessaire).
import { ErreurUtilisateur } from '../outils.js';

async function lire(url) {
  let reponse;
  try {
    reponse = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new ErreurUtilisateur('❌ Roblox ne répond pas, réessaie dans un moment.');
  }
  if (reponse.status === 429) throw new ErreurUtilisateur('⏳ Trop de demandes vers Roblox, réessaie dans une minute.');
  if (!reponse.ok) return null;
  return reponse.json();
}

/** Accepte « https://www.roblox.com/fr/games/123/nom » ou juste « 123 ». */
export function lirePlaceId(texte) {
  const propre = texte.trim();
  if (/^\d+$/.test(propre)) return propre;
  return propre.match(/roblox\.com\/(?:[a-z-]+\/)?games\/(\d+)/i)?.[1] ?? null;
}

export async function infosJeu(placeId) {
  const univers = (await lire(`https://apis.roblox.com/universes/v1/places/${placeId}/universe`))?.universeId;
  if (!univers) return null;
  const [jeux, votes, icones] = await Promise.all([
    lire(`https://games.roblox.com/v1/games?universeIds=${univers}`),
    lire(`https://games.roblox.com/v1/games/votes?universeIds=${univers}`).catch(() => null),
    lire(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${univers}&size=512x512&format=Png&isCircular=false`).catch(() => null),
  ]);
  const jeu = jeux?.data?.[0];
  if (!jeu) return null;
  const { upVotes = 0, downVotes = 0 } = votes?.data?.[0] ?? {};
  return {
    nom: jeu.name,
    description: jeu.description ?? '',
    createur: jeu.creator?.name ?? 'inconnu',
    enLigne: jeu.playing ?? 0,
    visites: jeu.visits ?? 0,
    favoris: jeu.favoritedCount ?? 0,
    joueursMax: jeu.maxPlayers ?? 0,
    likes: upVotes,
    appreciation: upVotes + downVotes ? Math.round((upVotes / (upVotes + downVotes)) * 100) : null,
    misAJour: jeu.updated ? Math.floor(Date.parse(jeu.updated) / 1000) : null,
    icone: icones?.data?.[0]?.imageUrl ?? null,
    lien: `https://www.roblox.com/games/${placeId}`,
  };
}
