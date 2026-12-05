// Réglages du front, modifiables dans .env.local (voir .env.example).

/**
 * true  -> API simulée (aucun back nécessaire)
 * false -> vrai back FastAPI
 * Par défaut : simulée.
 */
export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false'

/**
 * Mot de passe commun aux comptes de démonstration (jeu de données de test, pas un vrai secret).
 * Il sert aux boutons de connexion rapide de la page de connexion.
 * Valeur par défaut = celle du seed du back (backend/seed.py), pour que la connexion rapide
 * marche aussi bien avec l'API simulée qu'avec le vrai back.
 */
export const DEMO_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD || 'password123'
