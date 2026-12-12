import { api } from '../api'

// Noms complets des utilisateurs, retrouvés à partir de leur identifiant.
// Sert aux anciens commentaires, qui ne contiennent que `user_id`. Les nouveaux ont déjà une copie
// du nom de leur auteur (`author_snapshot`).
// Chaque nom n'est demandé qu'une fois (GET /users/{id}) puis gardé en mémoire.

const cache = new Map<string, Promise<string>>()

export function fetchUserName(userId: string): Promise<string> {
  let name = cache.get(userId)
  if (!name) {
    name = api.getUser(userId).then(
      (user) => user.profile.full_name || user.username,
      () => {
        cache.delete(userId) // on réessaiera la prochaine fois
        return 'Utilisateur inconnu'
      },
    )
    cache.set(userId, name)
  }
  return name
}
