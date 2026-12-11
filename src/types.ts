// Types TypeScript = miroir des données du back (docs/API_CONTRACT.md).
// Les noms de champs sont ceux des documents MongoDB du back (`_id`, `profile.full_name`, `content.text`…).
// Si le back change un champ, TypeScript signale à la compilation tous les endroits du front à corriger.

// ---------------------------------------------------------------------------
// Utilisateurs (collection MongoDB "users" + nœud Neo4j (:User {id, username}))
// ---------------------------------------------------------------------------

export interface UserProfileInfo {
  full_name: string
  bio: string
}

/**
 * Copie des compteurs d'abonnés, stockée dans MongoDB.
 * La vérité est dans Neo4j (les relations FOLLOWS) ; le back met les deux à jour à chaque abonnement.
 */
export interface UserStats {
  followers_count: number
  following_count: number
}

/** Utilisateur tel que renvoyé par le back (le document MongoDB, sans password_hash). */
export interface User {
  _id: string
  username: string
  email: string
  profile: UserProfileInfo
  stats: UserStats
  created_at: string
}

/** Version courte, utilisée dans les listes (abonnés, suggestions, annuaire). */
export type UserSummary = Pick<User, '_id' | 'username' | 'profile'>

/** Corps de POST /auth/register (schéma RegisterRequest du back). */
export interface RegisterRequest {
  username: string
  email: string
  password: string
  full_name: string
  bio: string
}

/** Corps de POST /auth/login (schéma LoginRequest du back). */
export interface LoginRequest {
  username: string
  password: string
}

/**
 * Réponse de POST /auth/login : un jeton JWT et l'identifiant de l'utilisateur.
 * Le front charge ensuite le profil avec GET /users/{user_id}.
 * Aucune route du back ne vérifie encore le jeton : le front ne l'utilise pas pour l'instant.
 */
export interface LoginResponse {
  access_token: string
  token_type: string
  user_id: string
}

// ---------------------------------------------------------------------------
// Publications (collection MongoDB "posts")
// ---------------------------------------------------------------------------

/** Copie du nom de l'auteur, enregistrée dans le post au moment de sa création. */
export interface AuthorSnapshot {
  username: string
  full_name: string
}

/** Commentaire imbriqué dans le post (tableau `comments`). */
export interface Comment {
  comment_id?: string
  user_id: string
  /**
   * Copie du nom de l'auteur. Le back ne l'enregistre pas (pour l'instant) dans les commentaires :
   * quand elle manque, le front va chercher le nom avec GET /users/{user_id}.
   */
  author_snapshot?: AuthorSnapshot
  text: string
  created_at: string
}

/** Image ou vidéo jointe à un post (tableau `media`), stockée par le back dans son dossier `uploads`. */
export interface Media {
  /** Adresse du fichier, utilisable telle quelle dans <img src> (le front la complète pour le vrai back). */
  url: string
  type: 'image' | 'video'
  mime_type: string
  filename: string
}

export interface Post {
  _id: string
  author_id: string
  author_snapshot: AuthorSnapshot
  content: { text: string }
  /** Images et vidéos jointes (absent sur les anciens posts). */
  media?: Media[]
  tags: string[]
  /** Identifiants des utilisateurs qui aiment ce post. */
  likes: string[]
  comments: Comment[]
  created_at: string
}

/**
 * Données d'une nouvelle publication. Le back attend un formulaire (multipart/form-data) :
 * champs `author_id`, `text`, `tags` (répété pour chaque tag) et `files` (répété pour chaque fichier).
 */
export interface PostCreate {
  author_id: string
  text: string
  tags: string[]
  /** Images (jpeg, png, gif, webp) ou vidéos (mp4, webm), 50 Mo maximum chacune. */
  files?: File[]
}

/** Types de fichiers acceptés par le back (posts.py, ALLOWED_MIME_TYPES) et taille maximale. */
export const ALLOWED_MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4', 'video/webm']
export const MAX_MEDIA_SIZE = 50 * 1024 * 1024

/** Corps de POST /posts/{id}/comments (schéma CommentCreate du back). */
export interface CommentCreate {
  user_id: string
  text: string
}

// ---------------------------------------------------------------------------
// Suggestions (calculées par Neo4j, complétées par MongoDB)
// ---------------------------------------------------------------------------

/** Format temporaire dû à la sérialisation des records Neo4j. À retirer quand le back renverra des objets. */
export type SocialUserPair = [id: string, username: string]

export interface FollowingResponse {
  user_id: string
  following: ({ following_id: string; following_username: string } | SocialUserPair)[]
}

export interface FollowersResponse {
  user_id: string
  followers: ({ follower_id: string; follower_username: string } | SocialUserPair)[]
}

export interface SuggestionsResponse {
  user_id: string
  suggestions: ({ suggested_id: string; suggested_username: string } | SocialUserPair)[]
}

export interface Suggestion {
  user: UserSummary
  /** Nombre de personnes que je suis et qui suivent cette personne. */
  mutual_count?: number
  /** Jusqu'à 3 de ces intermédiaires. */
  via?: UserSummary[]
}

// ---------------------------------------------------------------------------
// Trace des requêtes en base (en-tête optionnel X-Db-Trace)
// ---------------------------------------------------------------------------

export type DbName = 'mongodb' | 'neo4j'

export interface DbTraceEntry {
  db: DbName
  /** Description courte, ex. "Abonnements de l'utilisateur". */
  operation: string
  /** Requête Cypher ou MQL exécutée. */
  query: string
  /** Durée mesurée par le back ; null quand elle n'est pas connue (API simulée). */
  duration_ms: number | null
}
