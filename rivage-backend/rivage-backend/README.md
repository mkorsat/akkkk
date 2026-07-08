# Rivage — backend d'ingestion de flux

Ce serveur récupère les flux d'annonces des agences immobilières de Nice
(une fois l'accès obtenu auprès de chaque agence ou de son éditeur logiciel),
les normalise dans un format commun, et les expose via une API que le site
Rivage peut consommer.

**Ce backend ne contient aucune donnée en dur.** Tant que `config/sources.json`
est vide, l'API renvoie une liste vide — c'est volontaire, pour ne jamais
afficher de fausses annonces attribuées à une vraie agence.

## Installation

```bash
npm install
cp .env.example .env
```

## Configurer une source de flux

1. Obtenez l'URL du flux (et les identifiants si besoin) auprès de l'agence
   ou de son éditeur logiciel (Apimo, Hektor, Netty…).
2. Copiez `config/sources.example.json` en `config/sources.json` si ce n'est
   pas déjà fait, et ajoutez une entrée par agence. Chaque champ est expliqué
   dans le fichier d'exemple : `format` (`lff-xml` ou `json`), `itemPath`
   (où trouver la liste des biens dans le flux) et `fieldMap` (correspondance
   entre les noms de champs du flux et ceux attendus par Rivage : `ref`,
   `titre`, `quartier`, `type`, `prix`, `surface`, `pieces`).
3. Redémarrez le serveur, ou appelez `POST /api/refresh` pour forcer une
   récupération immédiate sans attendre le prochain cycle.

Le format exact de chaque flux varie d'une agence à l'autre : il est normal
d'ajuster `itemPath` et `fieldMap` en regardant un extrait réel du flux fourni.

### Agences sans flux : le format `html`

Certaines petites agences n'ont pas de flux XML/JSON exportable — seulement
leur propre page web. Pour ces cas, et uniquement avec l'accord explicite du
site concerné, utilisez `"format": "html"` : le backend lit alors directement
la page indiquée dans `url` et en extrait les annonces par motifs de texte
(prix, surface, pièces, référence). Champs spécifiques à ce format :

- `defaultQuartier` / `defaultType` : valeurs utilisées quand elles ne sont
  pas déductibles du texte de la page
- `itemLinkSelector` / `cardSelector` (optionnels) : à ajuster si l'extraction
  par défaut ne trouve pas les bonnes annonces sur un site donné

C'est plus fragile qu'un vrai flux (ça casse si l'agence refait son site) et
ça ne récupère que ce qui est affiché sur l'URL donnée (pas de pagination
automatique). Si l'agence utilise un logiciel de gestion avec extranet
(Netty, Hektor, moncompte.immo...), il vaut mieux lui demander un vrai flux
XML/JSON — la plupart de ces logiciels savent en générer un.

## Lancer le serveur

```bash
npm start
```

Le serveur écoute par défaut sur `http://localhost:3001` et rafraîchit
automatiquement tous les flux toutes les 30 minutes.

## Endpoints

- `GET /api/listings` — liste des annonces, filtrable par `quartier`, `type`
  (séparés par des virgules), `prixMax`, `piecesMin`, `sort`
  (`prix-asc` | `prix-desc` | `surface`)
- `GET /api/sources` — état de synchronisation de chaque agence connectée
- `GET /api/health` — vérification rapide que le serveur tourne
- `POST /api/refresh` — force une récupération immédiate de tous les flux

## Déployer le backend

Ce serveur doit tourner en continu quelque part (le site Rivage, lui, est un
artefact qui s'exécute dans le navigateur et ne peut pas héberger ce code).
Options simples : Railway, Render, Fly.io, ou un petit VPS avec `pm2` pour
garder le process actif. Une fois déployé, notez l'URL publique du backend
(ex. `https://rivage-backend.exemple.com`).

## Brancher le backend sur le site Rivage

Dans `rivage-nice.jsx`, renseignez la constante `API_BASE_URL` en haut du
fichier avec l'URL de ce backend déployé. Tant qu'elle est vide, le site
affiche les annonces de démonstration avec un bandeau qui l'indique
clairement.
