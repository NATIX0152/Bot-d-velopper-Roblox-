# Bot développeur Roblox

Bot Discord en français pour un serveur de création de jeux Roblox, avec son site.

- **Modération** : ban, kick, mute, warn, historique, clear, logs, tickets
- **Protections** (`/protections`) : anti-nuke, anti-raid, anti-spam, anti-lien, anti-invitation, anti-insulte, anti-arnaque
- **Vocales lock** (`/lock vocale`) : demande d'accès avec boutons Accepter / Refuser
- **Roblox** : projets, bugs, suggestions, recrutement, showcase, infos d'un jeu
- **Rôles** : rôle automatique à l'arrivée, `/roleall`, panneau de rôles
- **Assistant IA** (`/ia`) : désactivé par défaut

## 1. Créer le bot sur Discord

1. Va sur https://discord.com/developers/applications et clique sur **New Application**.
2. Page **Bot** : active **Server Members Intent** et **Message Content Intent**.
3. Page **Bot** : clique sur **Reset Token** et copie le token. **Ne le montre à personne** et ne le mets jamais sur GitHub.

## 2. Héberger le bot et le site sur Render

Choisis **Web Service** : le même service fait tourner le bot et affiche le site.

| Réglage | Valeur |
| --- | --- |
| Repository | ce dépôt |
| Build Command | `npm install` |
| Start Command | `npm start` |
| Health Check Path | `/sante` |

Dans **Environment**, ajoute `DISCORD_TOKEN` avec ton token.

**Offre gratuite ou payante ?**

- **Gratuite** : l'anti-veille intégré visite le site toutes les 10 minutes pour éviter la mise en veille. Mais **les données (réglages, sanctions, projets, stats) sont effacées** à chaque redémarrage ou mise à jour. C'est bien pour essayer.
- **Payante** : pas de mise en veille, et tu peux garder les données. Ajoute un **Disk** avec le chemin `/var/data`, puis la variable `BDD_CHEMIN` = `/var/data/bot.sqlite`.

### Sur ton PC

Installe Node.js 22.13 ou plus, copie `.env.example` en `.env`, remplis `DISCORD_TOKEN`, puis :

```
npm install
npm start
```

Ne lance pas le bot à deux endroits en même temps : il répondrait en double.

## 3. Régler le serveur

1. Invite le bot avec le bouton du site, ou avec le lien affiché dans les logs au démarrage. Il demande la permission **Administrateur** : garde bien ton token secret.
2. Dans **Paramètres du serveur > Rôles**, place le rôle du bot **tout en haut**. Sinon l'anti-nuke et les sanctions ne marchent pas sur les rôles au-dessus.
3. `/config salon` : logs, bienvenue, bugs, suggestions…
4. `/config role` : rôle automatique, rôle Membre (règlement), rôle Staff.
5. `/panneau` : poste le règlement, le choix des rôles ou les tickets.
6. `/protections` : vérifie ce qui est actif.

## Bon à savoir

- Les membres qui ont « Gérer les messages » ou le rôle Staff ne sont pas contrôlés par les filtres de messages.
- Anti-nuke : 5 actions dangereuses en 10 secondes. Il stoppe l'attaque mais ne recrée pas ce qui a été supprimé. Ajoute tes bots de confiance avec `/config confiance`.
- Anti-raid : 8 arrivées en 15 secondes. Pendant 10 minutes, les comptes de moins de 30 jours sont expulsés et les autres mute 1 h.
- Anti-lien : Roblox, GitHub, YouTube, Tenor et Discord sont autorisés. Ajoute un site avec `/config site-autoriser`.

## Activer l'assistant IA

Remplis une clé (`ANTHROPIC_API_KEY` pour Claude ou `OPENAI_API_KEY` pour OpenAI), `IA_MODELE` et `IA_SERVEUR_ID` (voir `.env.example`), puis redémarre. L'API est payante à l'usage. L'IA répond à `/ia` et quand on ping le bot, seulement sur le serveur indiqué.

## Modifier le code

`npm test` lance les tests. Après avoir changé une commande, `npm run site` met à jour la liste sur le site.
