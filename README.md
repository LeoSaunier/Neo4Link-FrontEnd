# Neo4Link — Front-end

Interface web du prototype de réseau social d'entreprise **Neo4Link**, qui combine deux bases NoSQL :

- **MongoDB** (documents) : comptes, profils, publications avec leurs likes et commentaires
- **Neo4j** (graphe) : abonnements `(:User)-[:FOLLOWS]->(:User)`, fil d'actualité, suggestions « amis d'amis »

Back-end : [Neo4Link-BackEnd](https://github.com/LeoSaunier/Neo4Link-BackEnd) (FastAPI). Le front suit
ses formats de données (voir [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md)).

## Démarrage rapide

Prérequis : [Node.js](https://nodejs.org/) 20.19+ ou 22.12+ (exigence de Vite 8).

```bash
npm install
npm run dev
```

Puis ouvrir http://localhost:5173.

Par défaut, le front utilise une **API simulée** (aucun back nécessaire) : 34 comptes de démo (le
réseau du « Karate Club de Zachary ») et une trentaine de publications. Sur la page de connexion,
un clic sur un compte de démo connecte directement avec le mot de passe de démo (`VITE_DEMO_PASSWORD`
dans [`.env.example`](.env.example)).

## Brancher le vrai back

1. Démarrer le back FastAPI (depuis son dossier `backend/` : `uvicorn main:app --reload`).
   Si le port 8000 est déjà pris sur ta machine, ajouter `--port 8001`.
2. Créer un fichier `.env.local` à la racine du front :

   ```bash
   VITE_USE_MOCK=false
   VITE_API_TARGET=http://localhost:8000
   ```

   (mettre `8001` si le back tourne sur ce port).
3. Relancer `npm run dev`.

Le front appelle `/api/...` ; le serveur de développement Vite retransmet vers `VITE_API_TARGET`
(voir `vite.config.ts`).

La connexion rapide utilise par défaut le même mot de passe de démo que le seed du back
(`backend/seed.py`). Les routes que le back n'a pas encore sont listées dans
[`docs/API_CONTRACT.md`](docs/API_CONTRACT.md) : les pages correspondantes afficheront une erreur.

## Docker

Le [`Dockerfile`](Dockerfile) construit le front avec Vite, puis le sert avec nginx sur le port 80.
nginx joue le rôle du proxy de Vite : `/api/...` est retransmis au back (préfixe `/api` retiré).

```bash
docker build -t neo4link-front .
docker run -p 3000:80 -e API_TARGET=http://backend:8000 neo4link-front
```

Puis ouvrir http://localhost:3000.

| Réglage | Quand | Défaut | Rôle |
| --- | --- | --- | --- |
| `VITE_USE_MOCK` | build (`--build-arg`) | `false` | `true` = API simulée, aucun back nécessaire |
| `API_TARGET` | démarrage (`-e`) | `http://backend:8000` | Adresse du back vue depuis le conteneur, sans `/` final |

- Back lancé dans un autre conteneur : les mettre sur un même réseau Docker et donner à `API_TARGET`
  le nom du conteneur du back (`http://<nom>:8000`).
- Back lancé directement sur la machine : `-e API_TARGET=http://host.docker.internal:8000`.
- Front seul, sans back : `docker build --build-arg VITE_USE_MOCK=true -t neo4link-front .`

## Scripts

| Commande | Rôle |
| --- | --- |
| `npm run dev` | Serveur de développement avec rechargement à chaud |
| `npm run build` | Vérification TypeScript + build de production dans `dist/` |
| `npm run preview` | Sert le build de production |
| `npm run lint` | Analyse statique du code (Oxlint) |

## Documentation

- [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md) : routes et formats du back, avec le statut de chaque route
- [`docs/FRONTEND.md`](docs/FRONTEND.md) : architecture du front, expliquée fichier par fichier, et scénario de démo
