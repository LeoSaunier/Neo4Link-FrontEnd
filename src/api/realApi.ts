import axios from 'axios'
import type {
  CommentCreate,
  DbTraceEntry,
  LoginRequest,
  LoginResponse,
  Post,
  PostCreate,
  RegisterRequest,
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
 * GET /users/{id} : le back retire le champ `_id` de sa réponse.
 * On le remet, puisqu'on connaît l'identifiant demandé.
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

/**
 * J'aime : le back n'a qu'une route, qui bascule (aime si ce n'était pas le cas, retire sinon)
 * et renvoie seulement "liked" ou "unliked". On relit ensuite le post (GET /posts/{id})
 * pour renvoyer au front le post à jour, avec sa vraie liste de likes.
 */
async function toggleLike(postId: string, userId: string): Promise<Post> {
  await request<'liked' | 'unliked' | null>('POST', `/posts/${enc(postId)}/like/${enc(userId)}`)
  return request<Post>('GET', `/posts/${enc(postId)}`)
}

// Toutes les URL du back sont ici. Voir docs/API_CONTRACT.md pour le statut de chaque route
// (certaines n'existent pas encore côté back : si le back choisit une autre URL, c'est la seule ligne à changer).
export const realApi: Neo4LinkApi = {
  register: (input: RegisterRequest) => request<User>('POST', '/auth/register', input),
  login,

  // Attention : le back ne renvoie pas encore `_id` dans cette liste (voir docs/API_CONTRACT.md)
  listUsers: () => request<UserSummary[]>('GET', '/users'),
  getUser,
  getUserPosts: (id) => request<Post[]>('GET', `/users/${enc(id)}/posts`),
  getFollowing: async (id) => {
    const { following } = await request<{
      following: ({ following_id: string; following_username: string } | [string, string])[]
    }>('GET', `/users/${enc(id)}/following`)

    return following.map((entry) => {
      const [userId, username] = Array.isArray(entry)
        ? entry
        : [entry.following_id, entry.following_username]

      return {
        _id: userId,
        username,
        profile: { full_name: '', bio: '' },
      }
    })
  },
  getFollowers: async (id) => {
    const { followers } = await request<{
      followers: ({ follower_id: string; follower_username: string } | [string, string])[]
    }>('GET', `/users/${enc(id)}/followers`)

    return followers.map((entry) => {
      const [userId, username] = Array.isArray(entry)
        ? entry
        : [entry.follower_id, entry.follower_username]

      return {
        _id: userId,
        username,
        profile: { full_name: '', bio: '' },
      }
    })
  },
  follow: async (id, targetId) => {
    await request<unknown>('POST', `/users/${enc(id)}/follow/${enc(targetId)}`)
  },
  unfollow: async (id, targetId) => {
    await request<unknown>('DELETE', `/users/${enc(id)}/follow/${enc(targetId)}`)
  },
  getFeed: (id, limit = 20) => request<Post[]>('GET', `/users/${enc(id)}/feed?limit=${limit}`),
  getSuggestions: async (id, limit = 10) => {
    const { suggestions } = await request<{
      suggestions: (
        | { suggested_id: string; suggested_username: string }
        | [string, string]
      )[]
    }>('GET', `/users/${enc(id)}/suggestions?limit=${limit}`)

    return suggestions.map((suggestion) => {
      const [suggestedId, username] = Array.isArray(suggestion)
        ? suggestion
        : [suggestion.suggested_id, suggestion.suggested_username]

      return {
        user: {
          _id: suggestedId,
          username,
          profile: { full_name: '', bio: '' },
        },
        mutual_count: 0,
        via: [],
      }
    })
  },
  createPost: (input: PostCreate) => request<Post>('POST', '/posts', input),
  // Même route pour aimer et ne plus aimer : c'est le back qui bascule
  likePost: toggleLike,
  unlikePost: toggleLike,
  addComment: (postId, input: CommentCreate) => request<Post>('POST', `/posts/${enc(postId)}/comments`, input),
}
