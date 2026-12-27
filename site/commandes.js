// Fichier généré par « npm run site ». Ne pas modifier à la main.
window.COMMANDES = [
 {
  "titre": "Modération",
  "commandes": [
   {
    "nom": "ban",
    "description": "Bannir quelqu'un",
    "staff": true,
    "sous": []
   },
   {
    "nom": "unban",
    "description": "Débannir quelqu'un",
    "staff": true,
    "sous": []
   },
   {
    "nom": "kick",
    "description": "Expulser quelqu'un",
    "staff": true,
    "sous": []
   },
   {
    "nom": "mute",
    "description": "Empêcher quelqu'un de parler pendant un moment",
    "staff": true,
    "sous": []
   },
   {
    "nom": "unmute",
    "description": "Rendre la parole à quelqu'un",
    "staff": true,
    "sous": []
   },
   {
    "nom": "warn",
    "description": "Donner un avertissement",
    "staff": true,
    "sous": []
   },
   {
    "nom": "unwarn",
    "description": "Retirer un avertissement",
    "staff": true,
    "sous": []
   },
   {
    "nom": "historique",
    "description": "Voir les sanctions de quelqu'un",
    "staff": true,
    "sous": []
   },
   {
    "nom": "clear",
    "description": "Supprimer des messages dans ce salon",
    "staff": true,
    "sous": []
   },
   {
    "nom": "slowmode",
    "description": "Limiter la vitesse des messages dans ce salon",
    "staff": true,
    "sous": []
   }
  ]
 },
 {
  "titre": "Vocales et salons",
  "commandes": [
   {
    "nom": "lock",
    "description": "Verrouiller une vocale ou un salon",
    "staff": false,
    "sous": [
     {
      "nom": "vocale",
      "description": "Lock ta vocale : il faudra demander l'accès pour entrer"
     },
     {
      "nom": "salon",
      "description": "Empêcher les membres d'écrire dans ce salon (staff)"
     }
    ]
   },
   {
    "nom": "unlock",
    "description": "Rouvrir une vocale ou un salon",
    "staff": false,
    "sous": [
     {
      "nom": "vocale",
      "description": "Rouvrir ta vocale"
     },
     {
      "nom": "salon",
      "description": "Laisser les membres écrire de nouveau (staff)"
     }
    ]
   }
  ]
 },
 {
  "titre": "Roblox",
  "commandes": [
   {
    "nom": "projet",
    "description": "Suivre les jeux en création",
    "staff": false,
    "sous": [
     {
      "nom": "creer",
      "description": "Créer la fiche d'un jeu"
     },
     {
      "nom": "voir",
      "description": "Voir la fiche d'un jeu"
     },
     {
      "nom": "liste",
      "description": "Voir tous les projets du serveur"
     },
     {
      "nom": "modifier",
      "description": "Changer le statut, l'avancement…"
     },
     {
      "nom": "equipe",
      "description": "Ajouter ou retirer quelqu'un de l'équipe"
     },
     {
      "nom": "supprimer",
      "description": "Supprimer la fiche d'un jeu"
     }
    ]
   },
   {
    "nom": "bug",
    "description": "Signaler et suivre les bugs",
    "staff": false,
    "sous": [
     {
      "nom": "signaler",
      "description": "Signaler un bug"
     },
     {
      "nom": "liste",
      "description": "Voir les bugs non corrigés"
     },
     {
      "nom": "statut",
      "description": "Changer le statut d'un bug (équipe du projet ou staff)"
     }
    ]
   },
   {
    "nom": "suggestion",
    "description": "Proposer une idée et voter",
    "staff": false,
    "sous": [
     {
      "nom": "creer",
      "description": "Proposer une idée"
     },
     {
      "nom": "statut",
      "description": "Changer le statut d'une suggestion (staff)"
     }
    ]
   },
   {
    "nom": "recrutement",
    "description": "Chercher quelqu'un pour ton jeu",
    "staff": false,
    "sous": []
   },
   {
    "nom": "showcase",
    "description": "Montrer ton jeu ou ta création",
    "staff": false,
    "sous": []
   },
   {
    "nom": "jeu",
    "description": "Voir les stats d'un jeu Roblox",
    "staff": false,
    "sous": []
   },
   {
    "nom": "ia",
    "description": "Demander de l'aide à l'IA sur Roblox Studio et Luau",
    "staff": false,
    "sous": []
   }
  ]
 },
 {
  "titre": "Serveur",
  "commandes": [
   {
    "nom": "stats",
    "description": "Voir les statistiques",
    "staff": false,
    "sous": [
     {
      "nom": "serveur",
      "description": "Statistiques du serveur"
     },
     {
      "nom": "membre",
      "description": "Statistiques d'une personne"
     }
    ]
   },
   {
    "nom": "aide",
    "description": "Voir toutes les commandes",
    "staff": false,
    "sous": []
   }
  ]
 },
 {
  "titre": "Réglages",
  "commandes": [
   {
    "nom": "protections",
    "description": "Voir, activer ou désactiver les protections du serveur",
    "staff": true,
    "sous": []
   },
   {
    "nom": "config",
    "description": "Régler le bot",
    "staff": true,
    "sous": [
     {
      "nom": "voir",
      "description": "Voir tous les réglages"
     },
     {
      "nom": "salon",
      "description": "Choisir le salon d'une fonction"
     },
     {
      "nom": "role",
      "description": "Choisir le rôle automatique, le rôle Membre ou le rôle Staff"
     },
     {
      "nom": "mot-ajouter",
      "description": "Interdire un mot"
     },
     {
      "nom": "mot-retirer",
      "description": "Autoriser de nouveau un mot"
     },
     {
      "nom": "site-autoriser",
      "description": "Autoriser un site dans l'anti-lien"
     },
     {
      "nom": "site-retirer",
      "description": "Ne plus autoriser un site"
     },
     {
      "nom": "confiance",
      "description": "Ajouter ou retirer quelqu'un que l'anti-nuke ignore (propriétaire)"
     }
    ]
   },
   {
    "nom": "panneau",
    "description": "Poster un panneau à boutons dans ce salon",
    "staff": true,
    "sous": [
     {
      "nom": "reglement",
      "description": "Règlement avec bouton « J'accepte »"
     },
     {
      "nom": "roles",
      "description": "Choix des rôles : scripteur, builder…"
     },
     {
      "nom": "tickets",
      "description": "Bouton pour ouvrir un ticket"
     }
    ]
   },
   {
    "nom": "roleall",
    "description": "Donner un rôle à tout le serveur",
    "staff": true,
    "sous": []
   }
  ]
 }
];
window.PROTECTIONS = [
 {
  "nom": "Anti-nuke",
  "description": "Stoppe un admin ou un bot qui détruit le serveur (salons, rôles, bans en masse)"
 },
 {
  "nom": "Anti-raid",
  "description": "Bloque les arrivées massives de comptes"
 },
 {
  "nom": "Anti-spam",
  "description": "Mute 5 min si trop de messages d'un coup"
 },
 {
  "nom": "Anti-lien",
  "description": "Supprime les liens, sauf les sites autorisés"
 },
 {
  "nom": "Anti-invitation",
  "description": "Supprime les invitations vers d'autres serveurs"
 },
 {
  "nom": "Anti-insulte",
  "description": "Supprime les insultes et les mots interdits"
 },
 {
  "nom": "Anti-arnaque",
  "description": "Supprime les faux sites Roblox et « Robux gratuits »"
 }
];
