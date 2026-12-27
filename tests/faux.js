// Faux serveur Discord pour tester sans connexion. À importer AVANT les fichiers du bot.
process.env.BDD_CHEMIN = ':memory:';
const { ChannelType, Collection, PermissionsBitField } = await import('discord.js');

let compteur = 1;
export const nouvelId = () => String(100000000000000000n + BigInt(compteur++));
const TOUT = new PermissionsBitField(PermissionsBitField.All);

export function creerServeur() {
  const serveur = {
    id: nouvelId(), name: 'Serveur test', memberCount: 3, afkChannelId: null, premiumSubscriptionCount: 0,
    createdTimestamp: Date.now(), iconURL: () => null,
    channels: { cache: new Collection() }, roles: { cache: new Collection() }, membres: new Collection(),
  };
  serveur.client = { user: { id: nouvelId() }, fetchInvite: async (code) => ({ guild: { id: code === 'nous' ? serveur.id : 'autre' } }) };
  serveur.members = {
    fetch: async (id) => {
      if (id === undefined) return serveur.membres;
      if (!serveur.membres.has(id)) throw new Error('Unknown Member');
      return serveur.membres.get(id);
    },
  };
  creerRole(serveur, '@everyone', { id: serveur.id, position: 0 });
  serveur.roleBot = creerRole(serveur, 'Bot', { position: 50, permissions: TOUT });
  serveur.members.me = creerMembre(serveur, { id: serveur.client.user.id, bot: true, roles: [serveur.roleBot], permissions: TOUT });
  serveur.proprietaire = creerMembre(serveur, { permissions: TOUT });
  serveur.ownerId = serveur.proprietaire.id;
  serveur.fetchOwner = async () => serveur.proprietaire;
  return serveur;
}

export function creerRole(serveur, name, { id = nouvelId(), position = 1, permissions = [], managed = false } = {}) {
  const role = {
    id, name, position, managed, guild: serveur, permissions: new PermissionsBitField(permissions),
    comparePositionTo: (autre) => position - autre.position,
  };
  serveur.roles.cache.set(id, role);
  return role;
}

export function creerMembre(serveur, { id = nouvelId(), bot = false, roles = [], permissions = [], ageJours = 400 } = {}) {
  const cache = new Collection(roles.map((r) => [r.id, r]));
  const membre = {
    id, guild: serveur, client: serveur.client, displayName: `m${id.slice(-3)}`, permissions: new PermissionsBitField(permissions),
    joinedTimestamp: Date.now(), mp: [], actions: [], kickable: true, moderatable: true, manageable: true, bannable: true,
    user: {
      id, bot, tag: `m${id.slice(-3)}`, username: `m${id.slice(-3)}`, createdTimestamp: Date.now() - ageJours * 86_400_000,
      displayAvatarURL: () => 'https://cdn.discordapp.com/a.png', send: async (t) => { membre.mp.push(t); },
    },
    roles: {
      cache,
      get highest() { return [...cache.values()].sort((a, b) => b.position - a.position)[0] ?? serveur.roles.cache.get(serveur.id); },
      add: async (r) => { cache.set(r.id, r); },
      remove: async (r) => { for (const x of r instanceof Collection ? r.values() : [r]) cache.delete(x.id); },
    },
    timeout: async (ms) => { membre.actions.push(['mute', ms]); },
    kick: async () => { membre.actions.push(['kick']); serveur.membres.delete(id); },
    voice: {
      channelId: null,
      get channel() { return serveur.channels.cache.get(membre.voice.channelId) ?? null; },
      setChannel: async (salon) => { await deplacer(membre, salon?.id ?? salon ?? null); },
    },
  };
  serveur.membres.set(id, membre);
  return membre;
}

export function creerSalon(serveur, name, type = ChannelType.GuildVoice) {
  const salon = {
    id: nouvelId(), name, type, guild: serveur, userLimit: 0, envoyes: [], modifies: new Map(),
    permissionsFor: () => TOUT,
    get members() { return serveur.membres.filter((m) => m.voice.channelId === salon.id); },
    send: async (contenu) => {
      const c = typeof contenu === 'string' ? { content: contenu } : contenu;
      const message = { ...c, id: nouvelId(), channelId: salon.id, url: 'https://discord.com/x', delete: async () => {}, react: async () => {} };
      salon.envoyes.push(message);
      return message;
    },
    messages: { edit: async (id, contenu) => { salon.modifies.set(id, contenu); } },
  };
  serveur.channels.cache.set(salon.id, salon);
  return salon;
}

// Simule l'évènement que Discord envoie à chaque changement de vocale.
const ecouteurs = [];
export const surVocal = (f) => ecouteurs.push(f);
export async function deplacer(membre, salonId) {
  const etat = (id) => ({ channelId: id, channel: membre.guild.channels.cache.get(id) ?? null, guild: membre.guild, member: membre });
  const ancien = etat(membre.voice.channelId);
  membre.voice.channelId = salonId;
  for (const f of ecouteurs) await f(ancien, etat(salonId));
}

/** Fausse commande, faux bouton ou faux formulaire. */
export function creerInteraction(membre, { options = {}, sous, commande, bouton, formulaire, champs = {}, salon } = {}) {
  const lire = (nom) => options[nom] ?? null;
  const reponses = [];
  const noter = (type) => async (contenu) => {
    if (type === 'reply' || type === 'update') i.replied = true;
    if (type === 'defer') i.deferred = true;
    else reponses.push({ type, ...(typeof contenu === 'string' ? { content: contenu } : contenu) });
  };
  const i = {
    guild: membre.guild, member: membre, user: membre.user, client: membre.guild.client, channel: salon, channelId: salon?.id,
    commandName: commande, customId: bouton ?? formulaire, reponses, deferred: false, replied: false,
    get derniere() { return reponses.at(-1); },
    get texte() { const r = reponses.at(-1); return [r?.content, ...(r?.embeds ?? []).map((e) => JSON.stringify(e.toJSON()))].filter(Boolean).join(' '); },
    inCachedGuild: () => true, isAutocomplete: () => false, isChatInputCommand: () => Boolean(commande),
    isButton: () => Boolean(bouton), isModalSubmit: () => Boolean(formulaire),
    options: {
      getSubcommand: () => sous, getString: lire, getInteger: lire, getBoolean: lire, getChannel: lire, getRole: lire, getAttachment: lire,
      getUser: (n) => lire(n)?.user ?? null, getMember: (n) => lire(n),
    },
    fields: { getTextInputValue: (c) => champs[c] ?? '' },
    reply: noter('reply'), editReply: noter('edit'), followUp: noter('followUp'), update: noter('update'),
    deferReply: noter('defer'), deferUpdate: noter('defer'), showModal: noter('modal'),
  };
  return i;
}
