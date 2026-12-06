import { Link } from 'react-router'
import { api } from '../api'
import { UserCard } from '../components/UserCard'
import { Card, EmptyState, ErrorBox, HowItWorks, PageHeader, Spinner } from '../components/ui'
import { useLoggedUser } from '../context/currentUser'
import { useAsync } from '../lib/useAsync'

/** Suggestions « amis d'amis » : GET /users/{id}/suggestions — parcours à 2 sauts dans Neo4j. */
export function SuggestionsPage() {
  const { user, graphVersion } = useLoggedUser()
  const suggestions = useAsync(() => api.getSuggestions(user._id, 12), [user._id, graphVersion])

  return (
    <div className="space-y-4">
      <PageHeader title="Suggestions" subtitle="Des personnes suivies par celles que vous suivez" dbs={['neo4j']} />

      <HowItWorks
        title="Comment ces suggestions sont-elles calculées ?"
        steps={[
          {
            db: 'neo4j',
            text: (
              <>
                Parcourir le graphe sur 2 niveaux : <code>(moi)-[:FOLLOWS]-&gt;(f)-[:FOLLOWS]-&gt;(s)</code>, en excluant les personnes
                déjà suivies.
              </>
            ),
          },
        ]}
      />

      {suggestions.loading && !suggestions.data && <Spinner />}
      {suggestions.error && <ErrorBox error={suggestions.error} onRetry={suggestions.reload} />}
      {suggestions.data?.length === 0 && (
        <EmptyState title="Aucune suggestion pour l'instant">
          Suivez quelques personnes depuis{' '}
          <Link to="/people" className="font-medium text-neo hover:underline">
            l'annuaire
          </Link>{' '}
          : leurs abonnements apparaîtront ici.
        </EmptyState>
      )}
      {suggestions.data && suggestions.data.length > 0 && (
        <Card className="divide-y divide-slate-100">
          {suggestions.data.map((s) => (
            <UserCard key={s.user._id} user={s.user}>
              {s.mutual_count !== undefined && (
                <p className="mt-0.5 text-xs text-slate-500">{s.mutual_count} en commun</p>
              )}
            </UserCard>
          ))}
        </Card>
      )}
    </div>
  )
}
