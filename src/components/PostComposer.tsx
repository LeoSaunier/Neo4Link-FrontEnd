import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { api } from '../api'
import { useLoggedUser } from '../context/currentUser'
import { errorMessage, parseList } from '../lib/format'
import { ALLOWED_MEDIA_TYPES, MAX_MEDIA_SIZE, type Post, type PostCreate } from '../types'
import { Avatar } from './Avatar'
import { CloseIcon } from './icons'
import { Button, Card } from './ui'

const inputClass =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm placeholder:text-slate-400 focus:border-neo focus:ring-2 focus:ring-neo/20 focus:outline-none'

const MAX_FILES = 4

/** Fichier choisi + adresse temporaire pour l'aperçu (créée par le navigateur, à libérer ensuite). */
interface SelectedFile {
  file: File
  previewUrl: string
}

/**
 * Formulaire de publication : POST /posts, envoyé comme un formulaire (texte, tags et fichiers).
 * Les images et vidéos sont vérifiées ici avec les mêmes règles que le back (type et taille),
 * pour prévenir l'utilisateur avant l'envoi.
 */
export function PostComposer({ onCreated }: { onCreated: (post: Post) => void }) {
  const { user } = useLoggedUser()
  const [text, setText] = useState('')
  const [tags, setTags] = useState('')
  const [files, setFiles] = useState<SelectedFile[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  // Libère les adresses d'aperçu quand le formulaire disparaît
  const filesRef = useRef(files)
  useEffect(() => {
    filesRef.current = files
  }, [files])
  useEffect(() => () => filesRef.current.forEach((f) => URL.revokeObjectURL(f.previewUrl)), [])

  const payload: PostCreate = {
    author_id: user._id,
    text,
    tags: parseList(tags.toLowerCase()),
    files: files.map((f) => f.file),
  }

  function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const chosen = [...(event.target.files ?? [])]
    event.target.value = '' // permet de rechoisir le même fichier plus tard
    const refused = chosen.filter((f) => !ALLOWED_MEDIA_TYPES.includes(f.type) || f.size > MAX_MEDIA_SIZE)
    const accepted = chosen
      .filter((f) => !refused.includes(f))
      .slice(0, MAX_FILES - files.length)
      .map((file) => ({ file, previewUrl: URL.createObjectURL(file) }))
    setFiles([...files, ...accepted])
    setError(
      refused.length > 0
        ? `Fichier refusé : ${refused.map((f) => f.name).join(', ')} (images jpeg, png, gif, webp ou vidéos mp4, webm de 50 Mo maximum)`
        : null,
    )
  }

  function removeFile(index: number) {
    URL.revokeObjectURL(files[index].previewUrl)
    setFiles(files.filter((_, i) => i !== index))
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault() // empêche le navigateur de recharger la page
    setSubmitting(true)
    setError(null)
    try {
      const post = await api.createPost(payload)
      files.forEach((f) => URL.revokeObjectURL(f.previewUrl))
      setText('')
      setTags('')
      setFiles([])
      onCreated(post)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} className="space-y-3 p-4">
        <div className="flex gap-3">
          <Avatar id={user._id} name={user.profile.full_name} />
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`Quoi de neuf, ${user.profile.full_name.split(' ')[0]} ?`}
            rows={3}
            className={inputClass}
          />
        </div>

        {files.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {files.map((f, i) => (
              <li key={f.previewUrl} className="relative">
                {f.file.type.startsWith('video/') ? (
                  <video src={f.previewUrl} className="size-20 rounded-lg bg-slate-900 object-cover" muted />
                ) : (
                  <img src={f.previewUrl} alt={f.file.name} className="size-20 rounded-lg object-cover" />
                )}
                <button
                  type="button"
                  onClick={() => removeFile(i)}
                  className="absolute -top-1.5 -right-1.5 rounded-full bg-slate-900 p-0.5 text-white hover:bg-red-600"
                  aria-label={`Retirer ${f.file.name}`}
                >
                  <CloseIcon className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <input
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          placeholder="Tags séparés par des virgules (ex. neo4j, équipe)"
          className={inputClass}
        />

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <input
              ref={fileInput}
              type="file"
              accept={ALLOWED_MEDIA_TYPES.join(',')}
              multiple
              onChange={addFiles}
              className="hidden"
              aria-label="Ajouter des images ou des vidéos"
            />
            <Button
              type="button"
              variant="secondary"
              onClick={() => fileInput.current?.click()}
              disabled={files.length >= MAX_FILES}
              title={files.length >= MAX_FILES ? `${MAX_FILES} fichiers maximum` : undefined}
            >
              Ajouter une image
            </Button>
            <details className="min-w-0 text-xs text-slate-500">
              <summary className="cursor-pointer select-none">Formulaire envoyé au back</summary>
              <pre className="mt-1 max-h-48 overflow-auto rounded-lg bg-slate-900 p-2 font-mono text-[11px] text-slate-200">
                POST /posts (multipart/form-data){'\n'}
                {`author_id = ${payload.author_id}\ntext      = ${JSON.stringify(payload.text)}\n`}
                {payload.tags.map((t) => `tags      = ${t}\n`).join('')}
                {files.map((f) => `files     = ${f.file.name} (${f.file.type}, ${Math.ceil(f.file.size / 1024)} Ko)\n`).join('')}
              </pre>
            </details>
          </div>
          <Button type="submit" disabled={submitting || !text.trim()} className="shrink-0">
            {submitting ? 'Publication…' : 'Publier'}
          </Button>
        </div>
      </form>
    </Card>
  )
}
