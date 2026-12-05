# Contrat d'API — Neo4Link

> **Ce document décrit le back tel qu'il est** (dépôt `Neo4Link-BackEnd`) :
> - `main` au commit `3b3b525` (branche de Mateo fusionnée) ;
> - la branche `Neo4J` de Léo au commit `8ec4fb7`, **pas encore fusionnée**.
>
> Chaque route porte un statut :
>
> | Statut | Signification |
> | --- | --- |
> | ✅ | Existe sur `main` |
> | 🔀 | Existe sur la branche `Neo4J`, pas encore sur `main` |
> | 🟡 | Déclarée dans le back, mais la fonction est vide (renvoie `null`) |
> | ⚪ | N'existe pas encore : proposition du front |
>
> Côté front, toutes les URL et toutes les conversions de format sont dans
> [`src/api/realApi.ts`](../src/api/realApi.ts). Les types TypeScript sont dans [`src/types.ts`](../src/types.ts).

---

## 1. Conventions

| Sujet | Convention |
| --- | --- |
| Base URL | `http://localhost:8000` (ou un autre port, voir `VITE_API_TARGET`). Le front passe par le proxy Vite (`/api/...` → back) |
| Identifiants | Champ `_id`, comme dans MongoDB. Utilisateurs : `u_` + 8 caractères hexadécimaux ; posts : `p_...`. C'est **le même identifiant** dans MongoDB (`_id`) et dans Neo4j (`(:User {id})`) |
| Dates | Chaîne ISO 8601 en UTC |
| Erreurs | Format FastAPI : `{"detail": "message"}` (`401`, `404`, `409`, `422`, `503`) |
| Identité de l'utilisateur | Le back renvoie un jeton JWT à la connexion, mais **aucune route ne le vérifie encore**. Les routes reçoivent l'identifiant de l'utilisateur dans l'URL ou le corps |
| Mot de passe | Jamais renvoyé : le back retire `password_hash` |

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
⚠️ Les routes d'abonnement du back ne mettent pas encore ces compteurs à jour (voir section 5).

### 2.2 Utilisateur — Neo4j

```cypher
(:User {id: "u_3f9a1c2b", username: "alice_g"})-[:FOLLOWS]->(:User {...})
```

### 2.3 Publication — collection MongoDB `posts`

```json
{
  "_id": "p_001",
  "author_id": "u_bob",
  "author_snapshot": { "username": "bob_doc", "full_name": "Bob Martin" },
  "content": { "text": "MongoDB gère les documents polymorphes sans migration de schéma !" },
  "tags": ["mongodb", "nosql"],
  "likes": ["u_alice"],
  "comments": [],
  "created_at": "2026-11-23T14:31:00+00:00"
}
```

- `author_snapshot` : copie du nom de l'auteur dans le post (le fil s'affiche sans relire `users`).
- `likes` : identifiants des utilisateurs qui aiment le post.
- `comments` : commentaires imbriqués. ⚪ Format proposé par le front : `{user_id, author_snapshot, text, created_at}`.

---

## 3. Routes

Légende des bases : 🟢 MongoDB · 🔵 Neo4j.

| Statut | Méthode | Route | Bases | Réponse réelle du back |
| --- | --- | --- | --- | --- |
| ✅ | `POST` | `/auth/register` | 🟢 🔵 | `201` utilisateur (avec `_id`) |
| ✅ | `POST` | `/auth/login` | 🟢 | `{access_token, token_type, user_id}` |
| ✅ | `GET` | `/users?limit=50` | 🟢 | liste d'utilisateurs **sans `_id`** ⚠️ |
| ✅ | `GET` | `/users/{id}` | 🟢 | utilisateur **sans `_id`** (le front le rajoute) |
| 🔀 | `POST` | `/users/{id}/follow/{target_id}` | 🟢 🔵 | `{status: "following", follower, following}` |
| 🔀 | `DELETE` | `/users/{id}/follow/{target_id}` | 🟢 🔵 | `{status: "unfollowed", follower, unfollowed}` |
| 🔀 | `GET` | `/users/{id}/followers` | 🟢 🔵 | `{user_id, followers: [{follower_id, follower_username}]}` ⚠️ |
| 🔀 | `GET` | `/users/{id}/following` | 🟢 🔵 | `{user_id, following: [{following_id, following_username}]}` ⚠️ |
| 🔀 | `GET` | `/users/{id}/suggestions` | 🟢 🔵 | `{user_id, suggestions: [{suggested_id, suggested_username}]}` (5 max) ⚠️ |
| ⚪ | `GET` | `/users/{id}/feed?limit=20` | 🔵 🟢 | attendu : liste de posts, plus récent d'abord |
| ⚪ | `GET` | `/users/{id}/posts` | 🟢 | attendu : liste de posts, plus récent d'abord |
| 🟡 | `POST` | `/posts` | 🟢 | renvoie `null` pour l'instant ; attendu : `201` post créé |
| ✅ | `GET` | `/posts/{id}` | 🟢 | post (`404` s'il n'existe pas) |
| ✅ | `DELETE` | `/posts/{id}` | 🟢 | `{message, post_id}` (non utilisé par le front) |
| ✅ | `POST` | `/posts/{id}/like/{user_id}` | 🟢 | `"liked"` ou `"unliked"` : la même route aime **et** retire le j'aime |
| 🟡 | `POST` | `/posts/{id}/comments` | 🟢 | renvoie `null` pour l'instant ; attendu : post mis à jour |

⚠️ **Abonnés, abonnements, suggestions** : le format ci-dessus est celui que le back *veut* renvoyer.
En pratique, les résultats Neo4j sont renvoyés tels quels et arrivent sous forme de listes sans noms de
champs (`[["u_bob", "bob_doc"]]`). Correction côté back : `[record.data() async for record in result]`.
La conversion de ces trois réponses vers le format du front est en cours côté front.

### Corps des requêtes (schémas Pydantic du back)

```python
class RegisterRequest(BaseModel):
    username: str      # 3 à 30 caractères
    email: EmailStr
    password: str      # 8 caractères minimum
    full_name: str
    bio: str = ""

class LoginRequest(BaseModel):
    username: str
    password: str

class PostCreate(BaseModel):
    author_id: str
    text: str
    tags: list[str] = []

class CommentCreate(BaseModel):
    user_id: str
    text: str
```

### Ce que le front fait pour s'adapter (`src/api/realApi.ts`)

| Route du back | Adaptation côté front |
| --- | --- |
| `POST /auth/login` | Récupère `user_id`, puis charge le profil avec `GET /users/{id}` |
| `GET /users/{id}` | Rajoute `_id` (le front connaît l'identifiant demandé) |
| `POST /posts/{id}/like/{user_id}` | Appelée pour aimer comme pour retirer le j'aime, puis relit le post avec `GET /posts/{id}` |
| `POST`/`DELETE /users/{id}/follow/{target_id}` | Appel direct, la réponse est ignorée |

---

## 4. Ce que chaque route fait dans les bases

C'est aussi ce que l'API simulée du front affiche dans le panneau « Coulisses ».

### `POST /auth/register` ✅ — double écriture avec retour arrière

```js
// 1. 🟢 MongoDB (le mot de passe est haché avec bcrypt avant)
db.users.insertOne({ _id, username, email, password_hash, profile: { full_name, bio },
                     stats: { followers_count: 0, following_count: 0 }, created_at })
```
```cypher
// 2. 🔵 Neo4j
MERGE (u:User {id: $user_id}) SET u.username = $username
```
Si l'étape 2 échoue, le back supprime le document créé à l'étape 1 et répond `503`.

### `POST /auth/login` ✅

```js
db.users.findOne({ username }, { password_hash: 1 })
```
Puis `bcrypt.checkpw` (avec un faux hash si le compte n'existe pas, pour que la réponse prenne le même
temps), et création d'un jeton JWT. Même message d'erreur que le nom ou le mot de passe soit faux.

### `POST /users/{id}/follow/{target_id}` 🔀

```js
db.users.findOne({ _id: id }) ; db.users.findOne({ _id: target_id })   // les deux comptes existent ?
```
```cypher
MATCH (u1:User {id: $user_id})-[r:FOLLOWS]->(u2:User {id: $target_user_id}) RETURN count(r) > 0 AS exists
MATCH (u1:User {id: $user_id}), (u2:User {id: $target_user_id}) MERGE (u1)-[:FOLLOWS]->(u2)
```
⚪ À ajouter côté back, seulement si la relation vient d'être créée :
```js
db.users.updateOne({ _id: id },        { $inc: { "stats.following_count": 1 } })
db.users.updateOne({ _id: target_id }, { $inc: { "stats.followers_count": 1 } })
```
Même logique en `-1` pour le désabonnement (`DELETE r`).

### `GET /users/{id}/suggestions` 🔀 — les « amis d'amis »

Requête actuelle du back :
```cypher
MATCH (user:User {id: $user_id})-[:FOLLOWS]->(following:User)-[:FOLLOWS]->(suggested:User)
WHERE NOT (user)-[:FOLLOWS]->(suggested) AND user.id <> suggested.id
RETURN DISTINCT suggested.id AS suggested_id, suggested.username AS suggested_username
LIMIT 5
```
⚪ Proposition pour la démo : classer par nombre d'intermédiaires.
```cypher
RETURN suggested.id AS suggested_id, suggested.username AS suggested_username,
       count(DISTINCT following) AS mutual_count
ORDER BY mutual_count DESC
LIMIT 5
```

### `POST /posts/{id}/like/{user_id}` ✅ — une route qui bascule

```js
// 1. Ajouter le j'aime, seulement s'il n'y est pas déjà
db.posts.updateOne({ _id: id, likes: { $ne: user_id } }, { $addToSet: { likes: user_id } })
// 2. Si rien n'a été modifié : le retirer
db.posts.updateOne({ _id: id, likes: user_id }, { $pull: { likes: user_id } })
```

### `GET /users/{id}/feed` ⚪ — Neo4j puis MongoDB

```cypher
MATCH (:User {id: $id})-[:FOLLOWS]->(f:User) RETURN collect(f.id) AS ids
```
```js
db.posts.find({ author_id: { $in: ids } }).sort({ created_at: -1 }).limit(20)
```
Avec un paramètre facultatif `?tag=` : ajouter `tags: tag` au filtre MongoDB.

### `POST /posts` 🟡 — copie de l'auteur dans le post

```js
db.users.findOne({ _id: author_id }, { username: 1, "profile.full_name": 1 })
db.posts.insertOne({ _id, author_id, author_snapshot: { username, full_name }, content: { text },
                     tags, likes: [], comments: [], created_at })
```

---

## 5. Points à régler côté back

1. **Branche `Neo4J`** : un utilisateur inconnu donne une erreur `500` au lieu de `404` (le `except Exception`
   rattrape aussi le `HTTPException(404)`), et les listes perdent leurs noms de champs (`record.data()`).
2. **Routes manquantes** : le fil (`GET /users/{id}/feed`), la publication (`POST /posts`), les posts d'un
   utilisateur, les commentaires.
3. **`_id`** absent de `GET /users` et `GET /users/{id}` : sans lui, l'annuaire ne permet ni d'ouvrir un
   profil ni de suivre quelqu'un.
4. **Compteurs `stats`** non mis à jour par l'abonnement et le désabonnement.
5. **Démarrage** : `email-validator` manque dans `requirements.txt` ; sans `.env` le back plante
   (`JWT_EXPIRE_HOURS`) et il n'y a pas de `.env.example` ; le seed vide les deux bases à chaque démarrage
   tant que `SEED_DEMO_DATA` n'est pas mis à `false`.

---

## 6. Optionnel : en-tête `X-Db-Trace` (panneau « Coulisses »)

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
proxy Vite), ajouter `expose_headers=["X-Db-Trace"]` au `CORSMiddleware`.
