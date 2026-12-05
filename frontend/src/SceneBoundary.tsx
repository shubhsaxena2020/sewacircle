// Keeps a failed 3D scene from taking the whole page down. Some GPUs pass the WebGL probe but cannot create the renderer's context
// (seen on an Intel HD 3000 laptop): three.js throws inside <Canvas>, and without a boundary React unmounts the entire Story page.
// On error this renders nothing, so the still image the page shows before the scene is live stays in place.
import { Component, type ReactNode } from 'react'

type Props = { children: ReactNode; onError?: (e: Error) => void }

export default class SceneBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(e: Error) { this.props.onError?.(e) }
  render() { return this.state.failed ? null : this.props.children }
}
