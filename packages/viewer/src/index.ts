import { TempleViewerElement } from './temple-viewer.ts';

export { TempleViewerElement };
export type { CameraState, QualityTier } from './scene.ts';

/** Register <temple-viewer>. Safe to call more than once. */
export function defineTempleViewer(tag = 'temple-viewer'): void {
  if (!customElements.get(tag)) customElements.define(tag, TempleViewerElement);
}

declare global {
  interface HTMLElementTagNameMap {
    'temple-viewer': TempleViewerElement;
  }
}
