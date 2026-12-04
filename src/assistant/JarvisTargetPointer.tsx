import { useEffect, useId, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { intersectGuideRects, placeJarvisTarget, type GuidePlacement, type GuideRect } from './jarvisTargetPlacement';

const targetAttribute = 'data-advis-guide-target';
type Cue = { target: string; root: HTMLDialogElement; bounds: GuideRect; placement: GuidePlacement };

function viewportBounds(): GuideRect {
  const view = window.visualViewport;
  const left = view?.offsetLeft ?? 0;
  const top = view?.offsetTop ?? 0;
  return {
    left, top,
    right: left + (view?.width ?? document.documentElement.clientWidth),
    bottom: top + (view?.height ?? document.documentElement.clientHeight),
  };
}

function elementBounds(element: HTMLElement): GuideRect {
  const rect = element.getBoundingClientRect();
  const left = rect.left + element.clientLeft;
  const top = rect.top + element.clientTop;
  return { left, top, right: left + element.clientWidth, bottom: top + element.clientHeight };
}

function clipBounds(target: HTMLElement, root: HTMLDialogElement): GuideRect | null {
  let bounds: GuideRect | null = viewportBounds();
  for (let node: HTMLElement | null = target; node && bounds; node = node.parentElement) {
    const style = window.getComputedStyle(node);
    if (node.hidden || node.inert || node.getAttribute('aria-hidden') === 'true'
      || style.visibility !== 'visible' || style.display === 'none'
      || style.contentVisibility === 'hidden' || Number(style.opacity) === 0) return null;
    if (node === target) continue;
    const clipX = node === root || style.overflowX !== 'visible';
    const clipY = node === root || style.overflowY !== 'visible';
    if (clipX || clipY) {
      const box = elementBounds(node);
      bounds = intersectGuideRects(bounds, {
        left: clipX ? box.left : bounds.left, right: clipX ? box.right : bounds.right,
        top: clipY ? box.top : bounds.top, bottom: clipY ? box.bottom : bounds.bottom,
      });
    }
    if (node === root) return bounds;
  }
  return null;
}

function registeredElement(root: HTMLDialogElement, target: string): HTMLElement | null {
  let found: HTMLElement | null = null;
  for (const node of root.querySelectorAll<HTMLElement>('[' + targetAttribute + ']')) {
    if (node.getAttribute(targetAttribute) !== target) continue;
    if (found || !(node instanceof HTMLElement)) return null;
    found = node;
  }
  return found;
}

function equalRect(a: GuideRect, b: GuideRect) {
  return a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom;
}

export function JarvisTargetPointer({ rootRef, target }: {
  rootRef: RefObject<HTMLDialogElement | null>;
  target: string | null;
}) {
  const clipId = useId();
  const [cue, setCue] = useState<Cue | null>(null);

  useEffect(() => {
    setCue(null);
    const root = rootRef.current;
    if (!root || !target) return;
    let frame: number | null = null;
    let measured: HTMLElement | null = null;
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
    resize?.observe(root);

    function measure() {
      frame = null;
      const node = root!.open && root!.isConnected ? registeredElement(root!, target!) : null;
      if (node !== measured) {
        if (measured) resize?.unobserve(measured);
        if (node) resize?.observe(node);
        measured = node;
      }
      if (!node || !node.getClientRects().length) return setCue(null);
      const bounds = clipBounds(node, root!);
      const rect = node.getBoundingClientRect();
      const visible = bounds && intersectGuideRects(rect, bounds);
      const placement = bounds && placeJarvisTarget(rect, bounds);
      if (!bounds || !visible || !placement) return setCue(null);
      const foreground = document.elementFromPoint((visible.left + visible.right) / 2, (visible.top + visible.bottom) / 2);
      if (!foreground || !node.contains(foreground)) return setCue(null);
      setCue(previous => previous?.target === target && previous.root === root
        && equalRect(previous.bounds, bounds) && equalRect(previous.placement.outline, placement.outline)
        && previous.placement.arrow?.side === placement.arrow?.side
        ? previous : { root: root!, target: target!, bounds, placement });
    }

    function schedule() {
      if (frame === null) frame = window.requestAnimationFrame(measure);
    }

    const changes = new MutationObserver(schedule);
    changes.observe(root, { subtree: true, childList: true, attributes: true,
      attributeFilter: ['open', 'hidden', 'inert', 'aria-hidden', 'class', 'style', targetAttribute] });
    root.addEventListener('scroll', schedule, true);
    root.addEventListener('load', schedule, true);
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule);
    window.visualViewport?.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('scroll', schedule);
    schedule();
    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      resize?.disconnect();
      changes.disconnect();
      root.removeEventListener('scroll', schedule, true);
      root.removeEventListener('load', schedule, true);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule);
      window.visualViewport?.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('scroll', schedule);
    };
  }, [rootRef, target]);

  if (!cue || target !== cue.target) return null;
  const { arrow, outline } = cue.placement;
  const bounds = cue.bounds;
  const arrowPath = arrow
    ? 'M ' + arrow.tail.x + ' ' + arrow.tail.y + ' L ' + arrow.tip.x + ' ' + arrow.tip.y
      + ' M ' + arrow.wingA.x + ' ' + arrow.wingA.y + ' L ' + arrow.tip.x + ' ' + arrow.tip.y
      + ' L ' + arrow.wingB.x + ' ' + arrow.wingB.y
    : null;

  return createPortal(<svg aria-hidden="true" focusable="false" data-advis-guide-pointer=""
    style={{ pointerEvents: 'none', position: 'fixed', inset: 0, width: '100%', height: '100%', zIndex: 60 }}
    fill="none" strokeLinejoin="round" strokeLinecap="round">
    <defs><clipPath id={clipId}><rect x={bounds.left} y={bounds.top} width={bounds.right - bounds.left} height={bounds.bottom - bounds.top} /></clipPath></defs>
    <g clipPath={'url(#' + clipId + ')'}>
      {(['#020617', '#67e8f9'] as const).map((stroke, index) => <g key={stroke} stroke={stroke} strokeWidth={index === 0 ? 6 : 2.5}>
        <rect x={outline.left} y={outline.top} width={outline.right - outline.left} height={outline.bottom - outline.top} rx="5" />
        {arrowPath && <path d={arrowPath} />}
      </g>)}
    </g>
  </svg>, cue.root);
}
