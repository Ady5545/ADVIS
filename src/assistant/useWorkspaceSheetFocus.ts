import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react';

const selector = 'a[href],button,input:not([type="hidden"]),select,textarea,summary,[tabindex]';

export function useWorkspaceSheetFocus(ref: RefObject<HTMLElement | null>, active: boolean) {
  const origin = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!active || !ref.current) return;
    const sheet = ref.current;
    origin.current = document.activeElement instanceof HTMLElement && !sheet.contains(document.activeElement)
      ? document.activeElement : null;
    const focus = window.requestAnimationFrame(() => {
      if (sheet.isConnected && !document.querySelector('dialog[open], [data-advis-workspace-blocker]')) {
        (sheet.querySelector<HTMLElement>('[data-advis-sheet-initial]') || sheet).focus({ preventScroll: true });
      }
    });
    return () => {
      window.cancelAnimationFrame(focus);
      const target = origin.current;
      origin.current = null;
      if (target?.isConnected && !target.closest('[inert]') &&
        (!document.activeElement || document.activeElement === document.body || sheet.contains(document.activeElement))) {
        target.focus({ preventScroll: true });
      }
    };
  }, [ref, active]);
}

export function handleWorkspaceSheetKey(event: KeyboardEvent<HTMLElement>, onClose?: () => void, locked = false) {
  if (event.defaultPrevented || document.querySelector('dialog[open], [data-advis-workspace-blocker]')) return;
  const sheet = event.currentTarget;
  if (event.key === 'Escape' && !locked && onClose) {
    event.preventDefault();
    event.stopPropagation();
    onClose();
    return;
  }
  if (event.key !== 'Tab') return;
  const scope = sheet.querySelector<HTMLElement>('[aria-label="Live screen viewer"]') ?? sheet;
  const elements = Array.from(scope.querySelectorAll<HTMLElement>(selector)).filter(element => {
    const visible = element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden';
    return visible && element.tabIndex >= 0 && !element.matches(':disabled,[aria-disabled="true"]')
      && !element.closest('[inert],[aria-hidden="true"]');
  });
  const first = elements[0];
  const last = elements[elements.length - 1];
  const active = document.activeElement;
  if (!first || !last) { event.preventDefault(); sheet.focus({ preventScroll: true }); }
  else if (!elements.some(element => element === active) || (event.shiftKey ? active === first : active === last)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus({ preventScroll: true });
  }
}
