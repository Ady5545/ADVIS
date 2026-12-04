import { useCallback, useEffect, useRef, type MouseEvent, type RefObject } from 'react';
import { justOpened, panelDeparture, type DeckSurfaces, type DrawableBox } from './deckMotionModel';

const maxOpenerAge = 500;
const duration = 230;
const ease = 'cubic-bezier(.23, 1, .32, 1)';
const boxOf = (element: Element) => {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x, y, width, height };
};
/** Visual continuity only; never handles focus, toggles panels, or delays close. */
export function useDeckMotion(root: RefObject<HTMLDivElement | null>, surfaces: DeckSurfaces, reduced: boolean) {
  const previous = useRef<DeckSurfaces>({ mission: false, palette: false, view: 'home' });
  const opener = useRef<{ box: DrawableBox; time: number } | null>(null);
  const capturePress = useCallback((event: MouseEvent<HTMLDivElement>) => {
    if (reduced) return;
    const trigger = event.target instanceof Element ? event.target.closest('button, [role="button"], a[href]') : null;
    if (!trigger || !event.currentTarget.contains(trigger) || trigger.matches(':disabled, [aria-disabled="true"]')) {
      opener.current = null;
      return;
    }
    const box = boxOf(trigger);
    opener.current = box.width && box.height ? { box, time: performance.now() } : null;
  }, [reduced]);

  const { mission, palette, view } = surfaces;
  useEffect(() => {
    const next = { mission, palette, view };
    const kind = justOpened(previous.current, next);
    previous.current = next;
    if (reduced || !kind) {
      if (reduced) opener.current = null;
      return;
    }
    const anchor = opener.current;
    opener.current = null;
    const source = anchor && performance.now() - anchor.time < maxOpenerAge ? anchor.box : null;
    let handle = 0, tries = 0, active: Animation | undefined;
    let animatedPanel: HTMLElement | undefined;
    const start = () => {
      const elements = root.current?.querySelectorAll<HTMLElement>(`[data-advis-motion-panel="${kind}"]`);
      const panel = elements && Array.from(elements).reverse().find(node => {
        const dialog = node.closest('dialog');
        return (!dialog || dialog.open) && node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden';
      });
      if (!panel) {
        if (++tries < 3) handle = window.requestAnimationFrame(start);
        return;
      }
      if (typeof panel.animate !== 'function') return;
      const from = panelDeparture(source, boxOf(panel));
      if (!from) return;
      // Individual translate/scale leave existing transforms (e.g. position alignment) intact.
      try {
        active = panel.animate([
          { translate: `${from.x}px ${from.y}px`, scale: String(from.scale), opacity: .77 },
          { translate: '0 0', scale: '1', opacity: 1 },
        ], { duration, easing: ease });
        panel.dataset.advisMotionRunning = 'true';
        animatedPanel = panel;
        active.onfinish = () => { delete panel.dataset.advisMotionRunning; };
      } catch {
        // In an older engine the sheet stays visible and interactive without the effect.
      }
    };
    handle = window.requestAnimationFrame(start);
    return () => {
      window.cancelAnimationFrame(handle);
      active?.cancel();
      if (animatedPanel) delete animatedPanel.dataset.advisMotionRunning;
    };
  }, [mission, palette, view, reduced, root]);

  return capturePress;
}
