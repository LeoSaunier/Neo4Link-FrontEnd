# Le front-end expliqué

Ce document explique comment le front est construit et pourquoi. Il sert à préparer la soutenance.
Le front suit le fonctionnement du back (formats décrits dans [`API_CONTRACT.md`](API_CONTRACT.md)).

---

## 1. Le rôle du front dans le projet

Le sujet demande un prototype qui montre **comment chaque base est utilisée et comment elles interagissent**.
Le front a donc deux missions :

1. Être une application crédible (un mini réseau social d'entreprise).
2. **Rendre visible ce qui se passe dans les bases** : c'est le rôle du panneau « Coulisses »,
   des pastilles MongoDB / Neo4j et du bouton « Document » sur chaque post.

```
Navigateur (React, port 5173)
   │  appels HTTP /api/...       ← affichés dans le panneau « Coulisses »
   ▼
Proxy Vite  ──►  Back FastAPI (port 8000)
                    ├──► MongoDB : comptes, profils, compteurs, publications (likes et commentaires inclus)
                    └──► Neo4j   : (:User {id, username})-[:FOLLOWS]->(:User)
```

Le front **ne parle jamais directement aux bases** : il ne connaît que l'API REST du back.

---

## 2. Les technologies et pourquoi

| Outil | Rôle | Pourquoi ce choix |
| --- | --- | --- |
| **React 19** | Construire l'interface en composants | Standard du marché, décidé par le groupe |
| **TypeScript** | JavaScript + types | Les types de `src/types.ts` reprennent les documents du back : si le back change un champ, la compilation signale les endroits à corriger |
| **Vite 8** | Serveur de développement et build | Démarrage instantané, proxy intégré vers le back |
| **Tailwind CSS 4** | Styles via des classes (`bg-white`, `p-4`…) | Pas de fichier CSS à maintenir, design cohérent |
| **React Router 8** | Plusieurs pages (URL) sans rechargement | `/login`, `/register`, `/`, `/people`, `/suggestions`, `/users/:id` |
| **axios** | Requêtes HTTP | Gestion simple des erreurs et des en-têtes |

Volontairement **pas** de Redux, TanStack Query, etc. : chaque bibliothèque en plus est une chose de plus à justifier.

---

## 3. L'organisation des fichiers

```
src/
├── main.tsx                 Point d'entrée : monte React, le routeur et le contexte utilisateur
├── App.tsx                  Table des routes (quelle URL -> quelle page)
├── config.ts                Réglages : API simulée ou réelle, mot de passe des comptes de démo
├── types.ts                 Types = miroir des documents du back
│
├── api/                     Tout ce qui parle au back
│   ├── api.ts               L'interface Neo4LinkApi (la liste des appels possibles) + ApiError
│   ├── index.ts             Choisit l'API réelle ou simulée selon VITE_USE_MOCK
│   ├── realApi.ts           Implémentation réelle : requêtes HTTP avec axios (toutes les URL sont ici)
│   ├── traceStore.ts        Journal des requêtes pour le panneau « Coulisses »
│   └── mock/
│       ├── mockApi.ts       Implémentation simulée : fausses bases en mémoire
│       └── seed.ts          Données de démo (Karate Club de Zachary)
│
├── context/                 L'utilisateur connecté, partagé par toute l'application
│   ├── currentUser.ts       Définition du contexte + hooks useCurrentUser / useLoggedUser
│   └── CurrentUserProvider.tsx   Connexion, inscription, reprise de session, Suivre / Ne plus suivre
│
├── lib/
│   ├── useAsync.ts          Hook maison : charger des données + états loading / error
│   ├── useDebouncedValue.ts Attend la fin de la frappe avant de lancer la recherche par hashtag
│   ├── userNames.ts         Noms des auteurs pour les anciens commentaires, qui n'en ont pas de copie
│   └── format.ts            Dates relatives, pluriels…
│
├── components/              Briques d'interface réutilisables
│   ├── Layout.tsx           Barre du haut + contenu + panneau Coulisses
│   ├── BackstagePanel.tsx   Le panneau « Coulisses »
│   ├── PostCard.tsx         Un post : texte, images, j'aime, commentaires, document MongoDB
│   ├── PostMedia.tsx        Images et vidéos d'un post
│   ├── PostComposer.tsx     Formulaire de publication (texte, tags, images ou vidéos)
│   ├── ErrorBoundary.tsx    Remplace un morceau qui plante par un message, au lieu d'une page blanche
│   ├── FollowButton.tsx     Bouton Suivre / Abonné
│   ├── UserCard.tsx, Avatar.tsx, RequireUser.tsx
│   └── ui.tsx, icons.tsx    Petits composants (badges, boutons, icônes…)
│
└── pages/                   Une page = une URL
    ├── LoginPage.tsx           /login        connexion + connexion rapide aux comptes de démo
    ├── RegisterPage.tsx        /register     inscription
    ├── FeedPage.tsx            /             fil d'actualité + publier
    ├── PeoplePage.tsx          /people       annuaire
    ├── SuggestionsPage.tsx     /suggestions  amis d'amis
    └── ProfilePage.tsx         /users/:id    profil, publications, abonnés, abonnements
```

---

## 4. Les idées importantes

### 4.1 Une interface, deux implémentations (API réelle / simulée)

`src/api/api.ts` décrit **ce que** le front peut demander (`login`, `getFeed`, `follow`, `likePost`…).
Deux fichiers disent **comment** :

- `realApi.ts` envoie de vraies requêtes HTTP au back FastAPI ;
- `mock/mockApi.ts` répond depuis la mémoire du navigateur.

Les pages importent seulement `api` depuis `src/api/index.ts`, qui choisit selon la variable
`VITE_USE_MOCK`. **Aucune page ne change** quand on passe du simulé au réel.

Intérêt : le front avance sans attendre le back, et la démo reste possible même si le back tombe.

### 4.2 L'API simulée imite le back

Dans `mockApi.ts`, les données sont rangées comme dans les vraies bases :

```ts
const mongo = { users, posts }          // documents complets (compteurs, likes et commentaires inclus)
const neo4j = { nodes, follows }        // nœuds (:User {id, username}) et relations FOLLOWS
```

Chaque méthode interroge ces deux « bases » dans le même ordre que le back, et note la requête
Cypher / MQL équivalente. Le panneau Coulisses affiche donc, en mode simulé, **l'équivalent des requêtes du
back**. Les durées par requête ne sont pas affichées en mode simulé, car elles ne seraient pas réelles.

**Avec le vrai back, le panneau ne montre que les appels HTTP** : le back n'envoie pas le détail de ses
requêtes. Il pourrait le faire avec l'en-tête optionnel `X-Db-Trace` (voir `API_CONTRACT.md`, partie 7).

### 4.3 Inscription : double écriture avec retour arrière

`POST /auth/register` :

1. **MongoDB** : le back hache le mot de passe (bcrypt) puis insère le document complet
   (`profile`, `stats` à zéro…).
2. **Neo4j** : il crée le nœud `(:User {id, username})`.
3. Si l'étape 2 échoue, il **supprime** le document de l'étape 1 et répond `503`.

C'est une façon simple de garder les deux bases cohérentes sans transaction distribuée
(on parle de « transaction compensatoire »).

**Connexion** (`POST /auth/login`) : le back vérifie le mot de passe avec bcrypt et renvoie un jeton JWT
et l'identifiant de l'utilisateur. Le front charge ensuite le profil avec `GET /users/{id}`.
Aucune route du back ne vérifie encore le jeton : le front garde simplement l'identifiant de
l'utilisateur et l'envoie dans les requêtes (`author_id`, `user_id`).

### 4.4 L'orchestration : exemple du fil d'actualité

`GET /users/{id}/feed` combine les deux bases :

1. **Neo4j** : `MATCH (:User {id: $id})-[:FOLLOWS]->(f) RETURN collect(f.id)` : qui est-ce que je suis ?
2. **MongoDB** : `db.posts.find({author_id: {$in: ids}}).sort({created_at: -1}).limit(20)` : leurs posts.

Il n'y a **pas de 3ᵉ requête** pour les noms des auteurs : chaque post contient une copie
`author_snapshot: {username, full_name}`. La clé de jointure entre les deux bases est
**l'identifiant utilisateur**, identique dans les deux.

**Recherche par hashtag** : quand on tape dans « Rechercher par hashtag », le front attend 0,3 s sans
nouvelle lettre (`useDebouncedValue`), puis redemande le fil au back avec `?tag=neo`. MongoDB ajoute
alors une regex à la requête : `tags: {$regex: "neo", $options: "i"}`. Appliquée à un tableau, elle
garde un post dès qu'**un** de ses tags contient « neo » (`#neo4j`, `#Neo4J`…), sans tenir compte
des majuscules. La recherche porte sur tout le fil, et elle apparaît dans le panneau Coulisses.

### 4.5 Le document « post » : tout au même endroit

Un post MongoDB contient sa copie de l'auteur, ses likes (`likes: [ids]`) et ses commentaires
(`comments: [...]`). C'est le principe du modèle document : **on range ensemble ce qu'on lit ensemble**,
une seule lecture suffit pour afficher un post complet. Le bouton **« Document »** sous chaque post le montre.

Les actions modifient le document de façon **atomique**, sans le relire avant.

**J'aime** : le back n'a qu'une route (`POST /posts/{id}/like/{user_id}`), qui bascule :

```js
// 1. Ajouter le j'aime, seulement s'il n'y est pas déjà ($ne)
db.posts.updateOne({_id, likes: {$ne: userId}}, {$addToSet: {likes: userId}})
// 2. Si rien n'a été modifié, c'est qu'il y était : le retirer
db.posts.updateOne({_id, likes: userId}, {$pull: {likes: userId}})
```

Le back répond seulement `"liked"` ou `"unliked"`. Le front relit donc le post (`GET /posts/{id}`)
pour afficher la vraie liste des likes.

**Commenter** : `updateOne({_id}, {$push: {comments: {comment_id, user_id, author_snapshot, text, created_at}}})`.
Le back renvoie le commentaire seul : le front relit donc le post. Chaque commentaire contient une copie du
nom de son auteur ; pour les plus anciens, qui ne l'ont pas, le front la demande avec `GET /users/{id}`.

**Publier avec des images** : le back reçoit un **formulaire** (`multipart/form-data`) et non du JSON,
car le JSON ne sait pas transporter de fichiers. Il écrit chaque fichier dans son dossier `uploads/` et
n'enregistre dans MongoDB que sa description (`media: [{url, type, mime_type, filename}]`). Le document
reste petit, et les fichiers lourds restent hors de la base.

### 4.6 Les compteurs d'abonnés : une copie à tenir à jour

La vérité sur les abonnements est dans Neo4j (les relations `FOLLOWS`). Mais le back garde aussi
les compteurs dans MongoDB (`stats.followers_count`, `stats.following_count`) pour afficher un profil
avec une seule lecture. Chaque abonnement (`POST /users/{id}/follow/{target_id}`) fait donc :

```cypher
MERGE (a)-[:FOLLOWS]->(b)                                            // Neo4j
```
```js
db.users.updateOne({_id: a}, {$inc: {"stats.following_count": 1}})   // MongoDB
db.users.updateOne({_id: b}, {$inc: {"stats.followers_count": 1}})
```

Les compteurs ne doivent être incrémentés **que si la relation n'existait pas déjà** (sinon ils dériveraient).
Le back vérifie donc d'abord que la relation a vraiment été créée (ou supprimée), et l'API simulée fait pareil.
Sur la page profil, les compteurs portent la pastille MongoDB, les listes d'abonnés viennent de Neo4j.

### 4.7 Les suggestions « amis d'amis »

`GET /users/{id}/suggestions` fait un parcours à **2 sauts** dans Neo4j :

```cypher
MATCH (me:User {id: $id})-[:FOLLOWS]->(f:User)-[:FOLLOWS]->(s:User)
WHERE NOT (me)-[:FOLLOWS]->(s) AND me.id <> s.id
RETURN DISTINCT s.id, s.username
LIMIT 5
```

Le back renvoie 5 personnes au maximum, sans ordre particulier. L'API simulée va un peu plus loin : elle
compte les contacts en commun (`count(DISTINCT f)`), trie par ce nombre et affiche « x en commun ».

Quand on clique « Suivre » sur une suggestion, le graphe change, la liste se recharge et la personne
disparaît. Si elle suit elle-même des gens, ils peuvent apparaître à leur tour. C'est un bon moment de démo.

### 4.8 Comment une page charge ses données

Toutes les pages utilisent le hook `useAsync` :

```ts
const feed = useAsync(() => api.getFeed(user._id), [user._id, graphVersion])
// feed.loading, feed.data, feed.error, feed.reload()
```

Le tableau `[user._id, graphVersion]` dit quand recharger. `graphVersion` est un compteur du contexte
utilisateur, augmenté à chaque abonnement / désabonnement : les pages qui dépendent du graphe
se mettent à jour d'elles-mêmes.

### 4.8 bis Les dates et le décalage d'une heure

MongoDB stocke les dates en UTC. Mais, par défaut, PyMongo les relit sans fuseau horaire : le back envoyait
donc `"2026-12-11T21:46:49.310000"` au lieu de `"…+00:00"`. Un navigateur lit une date sans fuseau comme une
heure **locale** : en France (UTC+1 l'hiver), un post publié à l'instant affichait « il y a 1 heure ».

C'est corrigé à la source : le back ouvre la connexion avec `tz_aware=True`, et ses dates ont maintenant leur
fuseau. Côté front, `realApi.ts` garde une sécurité (fonction `asUtc`) : si une date arrive sans fuseau, il
ajoute `Z` (= UTC). Les dates qui ont déjà un fuseau ne sont pas touchées.

### 4.8 ter Une erreur ne rend plus la page blanche

Si un composant React plante pendant l'affichage (par exemple quand le back change un format), React
efface par défaut toute l'application. `ErrorBoundary.tsx` est un « périmètre d'erreur » : autour de
chaque page et de chaque post, il remplace seulement le morceau fautif par un message.

### 4.9 Pourquoi un proxy Vite ?

Le navigateur bloque par défaut les appels d'une origine (`localhost:5173`) vers une autre
(`localhost:8000`) : c'est la règle **CORS**. Le back autorise déjà le port 5173, mais le proxy de Vite
fait de toute façon passer les appels par la même origine (`/api/...` → `localhost:8000/...`).

---

## 5. Scénario de démo proposé (≈ 10 min)

### Avec quoi faire la démo ?

| | Vrai back (`VITE_USE_MOCK=false`) | API simulée (par défaut) |
| --- | --- | --- |
| Données | Vraies bases, 5 comptes du seed du back | En mémoire, 34 comptes (Karate Club) |
| Panneau Coulisses | Les appels HTTP seulement | Les appels **et** les requêtes Cypher / MQL équivalentes |
| Rechargement de la page | Les données restent | Les données repartent de zéro |

Le plus parlant : dérouler le scénario avec le **vrai back**, puis passer à l'API simulée pour montrer les
requêtes, en disant clairement que c'est une simulation. Avec le vrai back, Neo4j Browser
(`http://localhost:7474`) permet aussi de montrer le graphe :
`MATCH p = (:User)-[:FOLLOWS]->(:User) RETURN p`.

### Déroulé avec le vrai back

Le seed du back crée `alice_g`, `bob_doc`, `claire_ai`, `david_ops` et `emma_dev`. Alice suit Bob et Claire,
Bob suit David, Claire suit Emma. Bob et Claire ont chacun une publication.

**Attention** : avec `SEED_DEMO_DATA=true` (valeur de `.env.example` et du `Dockerfile` du back), chaque démarrage
du back vide les deux bases et recrée ces données. C'est pratique pour partir d'un état connu, mais il ne faut
pas redémarrer le back pendant la démo.

1. **Créer un compte** : le document part dans MongoDB (mot de passe haché), **puis** le nœud dans Neo4j. Expliquer le retour arrière si Neo4j échoue.
2. **Annuaire** : suivre Bob et Claire. Une relation Neo4j **et** deux compteurs MongoDB changent à chaque fois.
3. **Fil** : les posts de Bob et de Claire apparaissent. Neo4j dit qui je suis, puis une seule requête MongoDB suffit grâce à `author_snapshot`. Essayer la recherche par hashtag avec `neo`.
4. **Liker et commenter** le post de Bob : `$addToSet` et `$push` sur le même document. Le bouton « Document » le montre.
5. **Publier** : se connecter en `bob_doc` (connexion rapide) et publier un post avec une image, puis se connecter en `alice_g`, qui suit Bob : le post est dans son fil.
6. **Suggestions**, toujours avec Alice : David et Emma, à 2 sauts. Suivre David : il disparaît de la liste.
7. **Profil** de Bob : les compteurs sont une copie dans MongoDB, les listes d'abonnés viennent de Neo4j.

### Déroulé avec l'API simulée

Les étapes sont les mêmes, avec les comptes du Karate Club. Ouvrir le panneau **Coulisses** avant de
commencer et le commenter à chaque étape : il affiche les requêtes de chaque base, dans l'ordre. Ne pas
recharger la page, sinon le compte créé à l'étape 1 disparaît. À l'étape 5, choisir un compte qui suit l'auteur
(visible dans la liste des abonnés de son profil).

---

## 6. Questions probables du jury

**Pourquoi ne pas tout mettre dans MongoDB ?**
Les suggestions demandent de parcourir le graphe sur plusieurs niveaux. Dans MongoDB, cela passe par
`$graphLookup` ou des `$lookup` successifs, de plus en plus coûteux à chaque niveau. Neo4j est conçu pour ça.

**Pourquoi ne pas tout mettre dans Neo4j ?**
Les publications, avec leurs likes et commentaires, sont des documents volumineux qui grossissent
avec le temps. Neo4j est optimisé pour garder le graphe en mémoire : on y garde seulement des
identifiants, un nom d'utilisateur et des relations.

**Pourquoi copier le nom de l'auteur dans chaque post ?**
Pour afficher le fil avec une seule requête MongoDB. Contrepartie : si quelqu'un change de nom,
ses anciens posts gardent l'ancien (il faudrait un `updateMany` sur ses posts).

**Les compteurs d'abonnés existent dans deux bases : que se passe-t-il si une écriture échoue ?**
Neo4j fait foi. En cas de doute, on peut recalculer les compteurs à partir des relations
(`COUNT { (u)<-[:FOLLOWS]-() }`) et corriger MongoDB.

**« O(1) par saut », vraiment ?**
Pas exactement. Neo4j utilise l'*index-free adjacency* : chaque nœud référence directement ses relations,
donc **suivre une relation** coûte O(1), sans recherche dans un index global. Un saut complet coûte donc
proportionnellement au **nombre de voisins** du nœud, et non à la taille totale de la base.

**Le front accède-t-il directement aux bases ?**
Non, uniquement à l'API REST. Les identifiants des bases restent côté serveur.

**Comment le front marche-t-il sans le back ?**
Grâce à l'API simulée, qui implémente la même interface que l'API réelle. On bascule avec `VITE_USE_MOCK`.

---

## 7. Ce qui reste à faire

**Avant la soutenance** : dérouler le scénario de la partie 5 avec le vrai back et les vraies bases, sur la
machine qui servira à la démo.

**Améliorations possibles** (rien n'est bloquant) :

- Vue graphe avec `react-force-graph-2d`. Les routes existent déjà dans le back (`GET /graph/visual` et
  `GET /graph/visual/user/{id}`), mais le front ne les utilise pas encore.
- Bouton pour supprimer un post : la route `DELETE /posts/{id}` existe dans le back.
- Faire vérifier le jeton JWT par le back, et l'envoyer depuis le front dans l'en-tête `Authorization`.
- Page benchmark `$graphLookup` vs Cypher (nécessite une route côté back).
