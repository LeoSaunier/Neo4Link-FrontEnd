import { useEffect, useState } from 'react'

/**
 * Renvoie `value`, mais seulement une fois qu'elle n'a plus changé pendant `delay` millisecondes.
 *
 * Sert à la recherche pendant la frappe : sans ce délai, taper « neo4j » enverrait 5 requêtes au back
 * (n, ne, neo, neo4, neo4j). Avec, une seule part, 0,3 s après la dernière lettre.
 */
export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer) // une nouvelle lettre annule l'envoi prévu
  }, [value, delay])

  return debounced
}
