import axios from 'axios'
import type {
  Comment,
  CommentCreate,
  DbTraceEntry,
  FollowersResponse,
  FollowingResponse,
  LoginRequest,
  LoginResponse,
  Post,
  PostCreate,
  RegisterRequest,
  SuggestionsResponse,
  User,
  UserSummary,
} from '../types'
import { ApiError, type Neo4LinkApi } from './api'
import { addTrace } from './traceStore'

// Implémentation "réelle" : de vrais appels HTTP vers le back FastAPI.
// baseURL '/api' : le proxy de Vite (vite.config.ts) retransmet vers http://localhost:8000.
const http = axios.create({ baseURL: '/api' })

type Method = 'GET' | 'POST' | 'DELETE'

/**
 * Envoie une requête, mesure sa durée et l'enregistre dans le journal des « Coulisses ».
 * Toutes les fonctions plus bas passent par ici.
 */
async function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const start = performance.now()
  try {
    const response = await http.request<T>({ method, url: path, data: body })
    addTrace({
      method,
      path,
      status: response.status,
      duration_ms: performance.now() - start,
      source: 'api',
      db: parseDbTrace(response.headers['x-db-trace']),
    })
    return response.data
  } catch (error) {
    const response = axios.isAxiosError(error) ? error.response : undefined
    addTrace({
      method,
      path,
      status: response?.status ?? 'réseau',
      duration_ms: performance.now() - start,
      source: 'api',
      db: parseDbTrace(response?.headers['x-db-trace']),
    })
    if (!response) {
      throw new ApiError(0, 'Le back ne répond pas. Est-il démarré sur le port 8000 ?')
    }
    if (response.status === 413) {
      // Renvoyé par le back, ou directement par nginx (conteneur Docker du front) avant même d'atteindre le back
      throw new ApiError(413, 'Fichier trop volumineux (50 Mo maximum).')
    }
    throw new ApiError(response.status, extractDetail(response.data))
  }
}

/** Lit l'en-tête optionnel X-Db-Trace (tableau JSON). Renvoie null s'il est absent ou invalide. */
function parseDbTrace(header: unknown): DbTraceEntry[] | null {
  if (typeof header !== 'string') return null
  try {
    const parsed: unknown = JSON.parse(header)
    return Array.isArray(parsed) ? (parsed as DbTraceEntry[]) : null
  } catch {
    return null
  }
}

/** FastAPI renvoie {"detail": "..."} ou, pour une erreur de validation (422), {"detail": [{msg}, ...]}. */
function extractDetail(data: unknown): string {
  if (data && typeof data === 'object' && 'detail' in data) {
    const detail = (data as { detail: unknown }).detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail)) {
      return detail.map((d) => (d && typeof d === 'object' && 'msg' in d ? String(d.msg) : String(d))).join(' ; ')
    }
  }
  return 'Erreur inattendue du serveur'
}

const enc = encodeURIComponent

// ---------------------------------------------------------------------------
// Adaptations au format du back
// ---------------------------------------------------------------------------

/**
 * GET /users/{id} : le profil complet, sans le hash du mot de passe.
 * Le back renvoie maintenant `_id`, ce qui n'était pas le cas au début du projet. On le remet quand même
 * par sécurité : c'est l'identifiant demandé, donc la valeur est la même.
 */
async function getUser(id: string): Promise<User> {
  const user = await request<Omit<User, '_id'>>('GET', `/users/${enc(id)}`)
  return { ...user, _id: id }
}

/**
 * POST /auth/login : le back renvoie un jeton et l'identifiant de l'utilisateur, pas le profil.
 * On charge donc le profil juste après avec GET /users/{id}.
 */
async function login(input: LoginRequest): Promise<User> {
  const { user_id } = await request<LoginResponse>('POST', '/auth/login', input)
  return getUser(user_id)
}

// ---------------------------------------------------------------------------
// Posts : remise au format attendu par le front
// ---------------------------------------------------------------------------

/**
 * Corrige le décalage d'une heure sur les dates.
 *
 * MongoDB stocke les dates en UTC, mais PyMongo les renvoie sans l'indiquer : le back envoie
 * "2026-12-11T21:46:49.310000" au lieu de "2026-12-11T21:46:49.310000+00:00". Or une date sans
 * fuseau horaire est lue par le navigateur comme une heure LOCALE : en France (UTC+1 l'hiver),
 * le post semble donc publié une heure plus tôt (« il y a 1 heure » juste après l'avoir publié).
 *
 * On ajoute « Z » (= UTC) quand aucun fuseau n'est indiqué. Une date qui en a déjà un
 * (« Z » ou « +00:00 », comme celles du seed) n'est pas modifiée.
 */
function asUtc(date: string): string {
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?)(\.\d+)?$/.exec(date)
  if (!match) return date
  const [, dateTime, fraction = ''] = match
  // ".310000" -> ".310" : les navigateurs ne garantissent que les millisecondes (3 chiffres)
  return `${dateTime}${fraction.slice(0, 4)}Z`
}

/**
 * Les fichiers envoyés sont servis par le back sur /uploads/... Depuis le navigateur, il faut passer
 * par le proxy (/api/uploads/...) : sinon c'est le serveur du front qui répond, avec la page de l'appli.
 */
function mediaUrl(url: string): string {
  return url.startsWith('/') ? `/api${url}` : url
}

/** Post tel que le back peut le renvoyer (le texte seul dans `content` sur les tout premiers posts). */
type BackPost = Omit<Post, 'content'> & { content: Post['content'] | string }

/** Remet un post du back au format du front : dates en UTC, adresses des images, texte. */
function normalizePost(post: BackPost): Post {
  return {
    ...post,
    content: typeof post.content === 'string' ? { text: post.content } : post.content,
    media: (post.media ?? []).map((m) => ({ ...m, url: mediaUrl(m.url) })),
    comments: (post.comments ?? []).map((c) => ({ ...c, created_at: asUtc(c.created_at) })),
    created_at: asUtc(post.created_at),
  }
}

async function getPost(postId: string): Promise<Post> {
  return normalizePost(await request<BackPost>('GET', `/posts/${enc(postId)}`))
}

async function getPostList(path: string): Promise<Post[]> {
  return (await request<BackPost[]>('GET', path)).map(normalizePost)
}

/**
 * Publication : le back attend un formulaire (multipart/form-data), pas du JSON, pour pouvoir
 * recevoir des fichiers. Un champ `tags` par tag et un champ `files` par fichier.
 * Le navigateur choisit lui-même l'en-tête Content-Type (avec la « frontière » entre les champs).
 */
async function createPost(input: PostCreate): Promise<Post> {
  const form = new FormData()
  form.append('author_id', input.author_id)
  form.append('text', input.text)
  for (const tag of input.tags) form.append('tags', tag)
  for (const file of input.files ?? []) form.append('files', file)
  return normalizePost(await request<BackPost>('POST', '/posts', form))
}

/**
 * J'aime : le back n'a qu'une route, qui bascule (aime si ce n'était pas le cas, retire sinon)
 * et renvoie seulement l'action effectuée. On relit ensuite le post (GET /posts/{id})
 * pour renvoyer au front le post à jour, avec sa vraie liste de likes.
 */
async function toggleLike(postId: string, userId: string): Promise<Post> {
  await request<unknown>('POST', `/posts/${enc(postId)}/like/${enc(userId)}`)
  return getPost(postId)
}

/** Commentaire : le back renvoie le commentaire seul. On relit le post pour avoir la liste complète. */
async function addComment(postId: string, input: CommentCreate): Promise<Post> {
  await request<Comment>('POST', `/posts/${enc(postId)}/comments`, input)
  return getPost(postId)
}

function toUserSummary(id: string, username: string): UserSummary {
  return { _id: id, username, profile: { full_name: '', bio: '' } }
}

// Toutes les URL du back sont dans ce fichier : si le back en change une, il n'y a que lui à modifier.
// Toutes ces routes existent côté back. Leur format est décrit dans docs/API_CONTRACT.md.
export const realApi: Neo4LinkApi = {
  register: (input: RegisterRequest) => request<User>('POST', '/auth/register', input),
  login,

  // Profils sans le hash du mot de passe (le back en renvoie 50 au maximum par défaut)
  listUsers: () => request<UserSummary[]>('GET', '/users'),
  getUser,
  getUserPosts: (id) => getPostList(`/users/${enc(id)}/posts`),
  getFollowing: async (id) => {
    const { following } = await request<FollowingResponse>('GET', `/users/${enc(id)}/following`)

    return following.map((entry) => {
      const [userId, username] = Array.isArray(entry) ? entry : [entry.following_id, entry.following_username]
      return toUserSummary(userId, username)
    })
  },
  getFollowers: async (id) => {
    const { followers } = await request<FollowersResponse>('GET', `/users/${enc(id)}/followers`)

    return followers.map((entry) => {
      const [userId, username] = Array.isArray(entry) ? entry : [entry.follower_id, entry.follower_username]
      return toUserSummary(userId, username)
    })
  },
  follow: async (id, targetId) => {
    await request<unknown>('POST', `/users/${enc(id)}/follow/${enc(targetId)}`)
  },
  unfollow: async (id, targetId) => {
    await request<unknown>('DELETE', `/users/${enc(id)}/follow/${enc(targetId)}`)
  },
  getFeed: (id, limit = 20, tag) => {
    // ?limit=20&tag=neo : la recherche par hashtag est faite par le back (regex MongoDB sur `tags`)
    const params = new URLSearchParams({ limit: String(limit) })
    if (tag) params.set('tag', tag)
    return getPostList(`/users/${enc(id)}/feed?${params}`)
  },
  getSuggestions: async (id, limit = 10) => {
    const { suggestions } = await request<SuggestionsResponse>('GET', `/users/${enc(id)}/suggestions?limit=${limit}`)

    return suggestions.map((entry) => {
      const [userId, username] = Array.isArray(entry) ? entry : [entry.suggested_id, entry.suggested_username]
      return { user: toUserSummary(userId, username) }
    })
  },
  createPost,
  // Même route pour aimer et ne plus aimer : c'est le back qui bascule
  likePost: toggleLike,
  unlikePost: toggleLike,
  addComment,
}
