import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api'
import { SearchIcon } from '../components/icons'
import { PostCard } from '../components/PostCard'
import { PostComposer } from '../components/PostComposer'
import { EmptyState, ErrorBox, HowItWorks, PageHeader, Spinner } from '../components/ui'
import { useLoggedUser } from '../context/currentUser'
import { useAsync } from '../lib/useAsync'
import { useDebouncedValue } from '../lib/useDebouncedValue'
import type { Post } from '../types'

/** « #Neo4j » -> « Neo4j » : le back attend le tag sans dièse (il ignore les majuscules). */
const normalizeTag = (tag: string) => tag.trim().replace(/^#/, '').trim()

/**
 * Fil d'actualité : GET /users/{id}/feed — Neo4j choisit les auteurs, MongoDB fournit les posts.
 * La recherche par hashtag est faite par le back (GET /users/{id}/feed?tag=neo) : MongoDB ne renvoie
 * que les posts dont un tag commence par le texte tapé. Elle porte donc sur tout le fil, pas
 * seulement sur les posts déjà affichés.
 */
export function FeedPage() {
  const { user, graphVersion, followingIds } = useLoggedUser()
  const [tagQuery, setTagQuery] = useState('')
  const searchedTag = normalizeTag(tagQuery)
  // On attend 0,3 s sans nouvelle lettre avant d'interroger le back (une requête au lieu d'une par touche)
  const debouncedTag = useDebouncedValue(searchedTag)

  // Rechargé quand l'utilisateur change, quand il suit / ne suit plus quelqu'un (graphVersion)
  // ou quand le hashtag recherché change
  const feed = useAsync(
    () => api.getFeed(user._id, 20, debouncedTag || undefined),
    [user._id, graphVersion, debouncedTag],
  )
  const [published, setPublished] = useState<Post | null>(null)
  const searching = searchedTag !== debouncedTag || (feed.loading && feed.data !== undefined)

  return (
    <div className="space-y-4">
      <PageHeader title="Fil d'actualité" subtitle="Les publications des personnes que vous suivez" dbs={['neo4j', 'mongodb']} />

      <HowItWorks
        title="Comment ce fil est-il construit ?"
        steps={[
          { db: 'neo4j', text: <>Trouver les personnes que je suis : <code>(moi)-[:FOLLOWS]-&gt;(f)</code></> },
          { db: 'mongodb', text: <>Lire leurs 20 publications les plus récentes : <code>db.posts.find(&#123;author_id: &#123;$in: …&#125;&#125;)</code></> },
          {
            db: 'mongodb',
            text: (
              <>
                Avec un hashtag, MongoDB ne garde que les posts dont un tag commence par le texte :{' '}
                <code>tags: &#123;$regex: "^neo", $options: "i"&#125;</code>
              </>
            ),
          },
          {
            db: 'mongodb',
            text: "Pas de requête en plus pour les auteurs : chaque post contient déjà une copie de leur nom (author_snapshot).",
          },
        ]}
      />

      <PostComposer onCreated={setPublished} />

      {published && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
          <span>Publié ! Ce post apparaîtra dans le fil des personnes qui vous suivent.</span>
          <span className="flex gap-3">
            <Link to={`/users/${user._id}`} className="font-medium underline">
              Voir sur mon profil
            </Link>
            <button onClick={() => setPublished(null)} className="text-emerald-600 hover:text-emerald-900">
              OK
            </button>
          </span>
        </div>
      )}

      <label className="block text-sm font-medium text-slate-700">
        Rechercher par hashtag
        <span className="relative mt-1 block">
          <SearchIcon className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-slate-400" />
          <input
            type="search"
            value={tagQuery}
            onChange={(event) => setTagQuery(event.target.value)}
            placeholder="Ex. neo pour #neo4j, #neo…"
            className="block w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-8 font-normal focus:border-neo focus:ring-2 focus:ring-neo/20 focus:outline-none"
          />
        </span>
        {searchedTag && (
          <span className="mt-1 block text-xs font-normal text-slate-500">
            {searching ? 'Recherche…' : `Posts avec un tag commençant par « ${debouncedTag} »`}
          </span>
        )}
      </label>

      {feed.loading && !feed.data && <Spinner />}
      {feed.error && <ErrorBox error={feed.error} onRetry={feed.reload} />}
      {feed.data?.length === 0 &&
        (debouncedTag ? (
          <EmptyState title="Aucune publication pour ce hashtag">
            Aucun tag ne commence par « {debouncedTag} ». Essayez un autre début de tag ou effacez la recherche.
          </EmptyState>
        ) : (
          <EmptyState title="Votre fil est vide">
            {followingIds.size === 0 ? 'Vous ne suivez encore personne. ' : 'Les personnes que vous suivez n’ont rien publié. '}
            <Link to="/suggestions" className="font-medium text-neo hover:underline">
              Voir les suggestions
            </Link>{' '}
            ou{' '}
            <Link to="/people" className="font-medium text-neo hover:underline">
              parcourir l'annuaire
            </Link>
            .
          </EmptyState>
        ))}
      {feed.data?.map((post) => <PostCard key={post._id} post={post} />)}
    </div>
  )
}
