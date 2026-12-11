# Contrat d'API — Neo4Link

> **Ce document décrit le back tel qu'il est** : dépôt `Neo4Link-BackEnd`, `main` au commit `61ad5ce`
> (11/12/2026). Toutes les routes utilisées par le front existent maintenant.
>
> Côté front, toutes les URL et toutes les conversions de format sont dans
> [`src/api/realApi.ts`](../src/api/realApi.ts). Les types TypeScript sont dans [`src/types.ts`](../src/types.ts).

---

## 1. Conventions

| Sujet | Convention |
| --- | --- |
| Base URL | `http://localhost:8000` (voir `VITE_API_TARGET`). Le front passe par le proxy (`/api/...` → back) : Vite en développement, nginx dans le conteneur Docker |
| Identifiants | Champ `_id`, comme dans MongoDB. Utilisateurs : `u_` + 8 caractères hexadécimaux ; posts : `p_...` ; commentaires : `c_...`. Même identifiant utilisateur dans MongoDB (`_id`) et Neo4j (`(:User {id})`) |
| Dates | ISO 8601 en UTC. ⚠️ Les dates enregistrées par le back (posts et commentaires créés via l'API) reviennent **sans fuseau** (`2026-12-11T21:46:49.310000`) : le front leur ajoute `Z` (voir section 4) |
| Erreurs | Format FastAPI : `{"detail": "message"}` (`401`, `404`, `409`, `413`, `415`, `422`, `503`) |
| Identité de l'utilisateur | Le back renvoie un jeton JWT à la connexion, mais **aucune route ne le vérifie**. Les routes reçoivent l'identifiant de l'utilisateur dans l'URL ou le corps |
| Mot de passe | Jamais renvoyé : le back retire `password_hash` |
| Fichiers | Servis par le back sur `/uploads/<nom>` (dossier `uploads/`). Depuis le navigateur : `/api/uploads/<nom>` |

---

## 2. Modèle de données

### 2.1 Utilisateur — collection MongoDB `users`

```json
{
  "_id": "u_3f9a1c2b",
  "username": "alice_g",
  "email": "alice@demo.fr",
  "profile": { "full_name": "Alice Moreau", "bio": "Passionnée par Neo4j" },
  "stats": { "followers_count": 12, "following_count": 7 },
  "created_at": "2026-11-23T14:31:00+00:00"
}
```

`stats` est une **copie** des compteurs d'abonnés : la vérité est dans Neo4j (les relations `FOLLOWS`).
Le back les met à jour à chaque abonnement / désabonnement.

### 2.2 Utilisateur — Neo4j

```cypher
(:User {id: "u_3f9a1c2b", username: "alice_g"})-[:FOLLOWS]->(:User {...})
```

### 2.3 Publication — collection MongoDB `posts`

```json
{
  "_id": "p_98fd1464",
  "author_id": "u_claire",
  "author_snapshot": { "username": "claire_ai", "full_name": "Claire Dubois" },
  "content": { "text": "Photo de l'équipe" },
  "media": [
    { "url": "/uploads/e104…dc25e.png", "type": "image", "mime_type": "image/png", "filename": "equipe.png" }
  ],
  "tags": ["equipe", "neo4j"],
  "likes": ["u_alice"],
  "likes_count": 1,
  "comments": [
    { "comment_id": "c_6d2955cb", "user_id": "u_alice", "text": "Super post !", "created_at": "2026-12-11T21:46:49.130000" }
  ],
  "created_at": "2026-12-11T21:46:49.310000"
}
```

- `author_snapshot` : copie du nom de l'auteur dans le post (le fil s'affiche sans relire `users`).
- `media` : images (jpeg, png, gif, webp) et vidéos (mp4, webm), 50 Mo maximum chacune. Absent sur les posts du seed.
- `likes` : identifiants des utilisateurs qui aiment le post ; `likes_count` est calculé par le back à la lecture.
- `comments` : commentaires imbriqués, **sans le nom de l'auteur** (seulement `user_id`). Le front va chercher
  le nom avec `GET /users/{user_id}` (une fois par personne). Proposition pour le back : ajouter un
  `author_snapshot` au commentaire, comme pour les posts.

---

## 3. Routes

Légende des bases : 🟢 MongoDB · 🔵 Neo4j.

| Méthode | Route | Bases | Corps envoyé | Réponse du back |
| --- | --- | --- | --- | --- |
| `POST` | `/auth/register` | 🟢 🔵 | JSON `RegisterRequest` | `201` utilisateur |
| `POST` | `/auth/login` | 🟢 | JSON `LoginRequest` | `{access_token, token_type, user_id}` |
| `GET` | `/users?limit=50` | 🟢 | — | liste d'utilisateurs |
| `GET` | `/users/{id}` | 🟢 | — | utilisateur |
| `POST` | `/users/{id}/follow/{target_id}` | 🟢 🔵 | — | `{status: "following", follower, target}` |
| `DELETE` | `/users/{id}/follow/{target_id}` | 🟢 🔵 | — | `{status: "unfollowed", follower, target}` |
| `GET` | `/users/{id}/followers` | 🟢 🔵 | — | `{user_id, followers: [{follower_id, follower_username}]}` |
| `GET` | `/users/{id}/following` | 🟢 🔵 | — | `{user_id, following: [{following_id, following_username}]}` |
| `GET` | `/users/{id}/suggestions` | 🟢 🔵 | — | `{user_id, suggestions: [{suggested_id, suggested_username}]}` (5 max) |
| `GET` | `/users/{id}/feed?limit=20&tag=…` | 🔵 🟢 | — | liste de posts, plus récent d'abord. `tag` facultatif, sans `#` : le front l'envoie pour la recherche par hashtag (voir section 5) |
| `GET` | `/users/{id}/posts?limit=50` | 🟢 | — | liste de posts, plus récent d'abord |
| `POST` | `/posts` | 🟢 | **formulaire** (voir ci-dessous) | post créé |
| `GET` | `/posts/{id}` | 🟢 | — | post (`404` s'il n'existe pas) |
| `DELETE` | `/posts/{id}` | 🟢 | — | `{message, post_id}` (non utilisé par le front) |
| `POST` | `/posts/{id}/like/{user_id}` | 🟢 | — | `{post_id, action: "liked" \| "unliked"}` : la même route aime **et** retire le j'aime |
| `POST` | `/posts/{id}/comments` | 🟢 | JSON `CommentCreate` | `201` le commentaire seul |
| `GET` | `/graph/visual` et `/graph/visual/user/{id}` | 🔵 | — | `{nodes: [{id, username}], links: [{source, target}]}` (pas encore utilisé par le front) |

### Corps des requêtes

```python
class RegisterRequest(BaseModel):   # JSON
    username: str      # 3 à 30 caractères
    email: EmailStr
    password: str      # 8 caractères minimum
    full_name: str
    bio: str = ""

class LoginRequest(BaseModel):      # JSON
    username: str
    password: str

class CommentCreate(BaseModel):     # JSON
    user_id: str
    text: str
```

`POST /posts` attend un **formulaire** (`multipart/form-data`), pas du JSON, pour pouvoir recevoir des fichiers :

| Champ | Obligatoire | Répété | Contenu |
| --- | --- | --- | --- |
| `author_id` | oui | non | identifiant de l'auteur |
| `text` | oui | non | texte du post |
| `tags` | non | une fois par tag | ex. `tags=neo4j` puis `tags=equipe` |
| `files` | non | une fois par fichier | image ou vidéo (types ci-dessus, 50 Mo max) |

---

## 4. Ce que fait le front pour s'adapter (`src/api/realApi.ts`)

| Réponse du back | Adaptation côté front |
| --- | --- |
| `POST /auth/login` | Récupère `user_id`, puis charge le profil avec `GET /users/{id}` |
| `GET /users/{id}` | Rajoute `_id` s'il manque (le front connaît l'identifiant demandé) |
| Abonnés, abonnements, suggestions | Transforme `{follower_id, follower_username}` (etc.) en utilisateurs du front ; le nom d'utilisateur s'affiche faute de nom complet |
| Posts (fil, profil, post seul, création) | `normalizePost` : ajoute `Z` aux dates sans fuseau, préfixe les adresses des médias par `/api`, accepte un `content` réduit au texte seul |
| `POST /posts/{id}/like/{user_id}` | Appelée pour aimer comme pour retirer le j'aime, puis relit le post avec `GET /posts/{id}` |
| `POST /posts/{id}/comments` | Le back renvoie le commentaire seul : le front relit le post avec `GET /posts/{id}` |
| Commentaire sans nom d'auteur | Le front affiche son propre nom, ou cherche le nom avec `GET /users/{user_id}` (mémorisé) |
| `413` (fichier trop gros, renvoyé par le back ou par nginx) | Message « Fichier trop volumineux (50 Mo maximum) » |

**Pourquoi le décalage d'une heure ?** Le back enregistre `datetime.now(timezone.utc)` : MongoDB le stocke
bien en UTC, mais PyMongo le relit sans fuseau, et FastAPI l'envoie donc sans `Z` ni `+00:00`. Un navigateur
lit une date sans fuseau comme une heure **locale** : en France (UTC+1 l'hiver), le post paraît publié une
heure plus tôt. Correction côté back possible : `AsyncMongoClient(MONGO_URI, tz_aware=True)` dans
`databases.py` ; la correction du front reste sans effet sur une date qui a déjà son fuseau.

---

## 5. Ce que chaque route fait dans les bases

C'est aussi ce que l'API simulée du front affiche dans le panneau « Coulisses ».

### `POST /auth/register` — double écriture avec retour arrière

```js
db.users.insertOne({ _id, username, email, password_hash, profile: { full_name, bio },
                     stats: { followers_count: 0, following_count: 0 }, created_at })   // 🟢
```
```cypher
MERGE (u:User {id: $user_id}) SET u.username = $username                                // 🔵
```
Si l'écriture Neo4j échoue, le back supprime le document MongoDB et répond `503`.

### `POST /users/{id}/follow/{target_id}` — une relation Neo4j + deux compteurs MongoDB

```cypher
MATCH (u1:User {id: $user_id})-[r:FOLLOWS]->(u2:User {id: $target_user_id}) RETURN count(r) > 0 AS exists
MATCH (u1:User {id: $user_id}), (u2:User {id: $target_user_id}) MERGE (u1)-[:FOLLOWS]->(u2)
```
```js
db.users.updateOne({ _id: target_id }, { $inc: { "stats.followers_count": 1 } })
db.users.updateOne({ _id: id },        { $inc: { "stats.following_count": 1 } })
```
⚠️ Le back incrémente les compteurs même si la relation existait déjà (et décrémente au désabonnement
même si elle n'existait pas) : les compteurs peuvent dériver.

### `GET /users/{id}/feed` — Neo4j puis MongoDB

```cypher
MATCH (user:User {id: $user_id}) OPTIONAL MATCH (user)-[:FOLLOWS]->(following:User)
RETURN collect(DISTINCT following.id) AS following_ids
```
```js
db.posts.find({ author_id: { $in: following_ids } }).sort({ created_at: -1 }).limit(20)
```

**Recherche par hashtag** (`?tag=neo`) : le front l'envoie pendant la frappe (0,3 s après la dernière
lettre) et attend les posts dont **un des tags commence** par le texte, majuscules ignorées
(`neo` → `#neo`, `#neo4j`, `#Neo4J`). MongoDB applique la regex à chaque élément du tableau `tags` :

```js
db.posts.find({ author_id: { $in: following_ids }, tags: { $regex: "^neo", $options: "i" } })
```

⚠️ Le back utilise aujourd'hui `^neo$` (`mongo_repo.py`, `find_feed_posts`) : le `$` impose que le tag
**finisse** aussi là, donc seul `#neo` est trouvé. Il faut retirer le `$` (voir section 6).

### `GET /users/{id}/suggestions` — les « amis d'amis »

```cypher
MATCH (user:User {id: $user_id})-[:FOLLOWS]->(following:User)-[:FOLLOWS]->(suggested:User)
WHERE NOT (user)-[:FOLLOWS]->(suggested) AND user.id <> suggested.id
RETURN DISTINCT suggested.id AS suggested_id, suggested.username AS suggested_username
LIMIT 5
```

### `POST /posts` — fichiers sur disque, document dans MongoDB

1. Chaque fichier est vérifié (type, taille) puis écrit dans `uploads/` sous un nom aléatoire.
2. ```js
   db.users.findOne({ _id: author_id }, { password_hash: 0 })     // copie du nom de l'auteur
   db.posts.insertOne({ _id, author_id, author_snapshot, content: { text }, media: [...], tags,
                        likes: [], comments: [], created_at })
   ```
   Si l'insertion échoue, les fichiers déjà écrits sont supprimés.

### `POST /posts/{id}/like/{user_id}` — une route qui bascule

```js
db.posts.updateOne({ _id: id, likes: { $ne: user_id } }, { $addToSet: { likes: user_id } })  // 1. ajouter
db.posts.updateOne({ _id: id, likes: user_id },          { $pull: { likes: user_id } })      // 2. sinon retirer
```

### `POST /posts/{id}/comments`

```js
db.users.findOne({ _id: user_id })
db.posts.updateOne({ _id: id }, { $push: { comments: { comment_id, user_id, text, created_at } } })
```

---

## 6. Points à régler côté back

1. **Recherche par hashtag** : dans `mongo_repo.py` (`find_feed_posts`), remplacer
   `f"^{re.escape(tag)}$"` par `f"^{re.escape(tag)}"` pour trouver les tags qui **commencent** par le texte.

Réglés le 11/12 (commits `2ee18b3` et `39e6bee`) : dates avec fuseau (`tz_aware=True`), nom de l'auteur
dans les nouveaux commentaires (`author_snapshot`), compteurs d'abonnés modifiés seulement si la relation
change. Le front accepte les deux formats (anciens commentaires sans nom, anciennes dates sans fuseau).

---

## 7. Optionnel : en-tête `X-Db-Trace` (panneau « Coulisses »)

**Le front fonctionne sans.** S'il est présent, le front affiche le détail des requêtes exécutées par le back.

Le back peut ajouter à chaque réponse un en-tête HTTP `X-Db-Trace` contenant un tableau JSON
(`json.dumps(..., ensure_ascii=True)`) :

```json
[
  { "db": "neo4j",   "operation": "Abonnements",       "query": "MATCH (:User {id: $id})-[:FOLLOWS]->(f) RETURN collect(f.id)", "duration_ms": 3.2 },
  { "db": "mongodb", "operation": "Posts des abonnés", "query": "db.posts.find({author_id: {$in: [...]}})",                     "duration_ms": 5.8 }
]
```

Mise en œuvre possible : chaque repository ajoute une entrée dans une `contextvars.ContextVar`, et un
middleware la sérialise dans l'en-tête. Si le front appelle l'API depuis une autre origine (sans le
proxy), ajouter `expose_headers=["X-Db-Trace"]` au `CORSMiddleware`.
