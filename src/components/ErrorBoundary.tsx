import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  /** Ce qu'on affiche à la place du contenu qui a planté. `reset` permet de réessayer. */
  fallback: (error: Error, reset: () => void) => ReactNode
  /** Quand cette valeur change (ex. l'adresse de la page), on oublie l'erreur et on réessaie. */
  resetKey?: unknown
  children: ReactNode
}

interface State {
  error: Error | null
  /** Dernière valeur de `resetKey` vue, pour détecter un changement. */
  resetKey: unknown
}

/**
 * « Périmètre d'erreur » React : si un composant à l'intérieur plante pendant l'affichage
 * (par exemple parce que le back a renvoyé un format inattendu), seul ce morceau est remplacé
 * par un message, au lieu que toute la page devienne blanche.
 *
 * C'est le seul cas où React impose une classe plutôt qu'une fonction.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, resetKey: undefined }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  /** Avant chaque affichage : si `resetKey` a changé, on oublie l'erreur précédente. */
  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.resetKey ? { error: null, resetKey: props.resetKey } : null
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Erreur d’affichage rattrapée :', error, info.componentStack)
  }

  render() {
    if (this.state.error) return this.props.fallback(this.state.error, () => this.setState({ error: null }))
    return this.props.children
  }
}
