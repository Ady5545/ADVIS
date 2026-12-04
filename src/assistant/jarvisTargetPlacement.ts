export type GuideRect = { left: number; top: number; right: number; bottom: number };
type Point = { x: number; y: number };
type Side = 'top' | 'bottom' | 'left' | 'right';
type Arrow = { side: Side; tip: Point; tail: Point; wingA: Point; wingB: Point };
export type GuidePlacement = { outline: GuideRect; arrow: Arrow | null };

export function intersectGuideRects(first: GuideRect, second: GuideRect): GuideRect | null {
  if (![first.left, first.top, first.right, first.bottom, second.left, second.top, second.right, second.bottom].every(Number.isFinite)) return null;
  const result = {
    left: Math.max(first.left, second.left), top: Math.max(first.top, second.top),
    right: Math.min(first.right, second.right), bottom: Math.min(first.bottom, second.bottom),
  };
  return result.left < result.right && result.top < result.bottom ? result : null;
}

export function placeJarvisTarget(target: GuideRect, bounds: GuideRect): GuidePlacement | null {
  const visible = intersectGuideRects(target, bounds);
  if (!visible || visible.right - visible.left < 8 || visible.bottom - visible.top < 8) return null;

  const outline = {
    left: Math.max(bounds.left, visible.left - 3),
    top: Math.max(bounds.top, visible.top - 3),
    right: Math.min(bounds.right, visible.right + 3),
    bottom: Math.min(bounds.bottom, visible.bottom + 3),
  };
  const available: [Side, number][] = [
    ['top', outline.top - bounds.top], ['bottom', bounds.bottom - outline.bottom],
    ['left', outline.left - bounds.left], ['right', bounds.right - outline.right],
  ];
  const side = available.find(([, space]) => space >= 22)?.[0];
  if (!side) return { outline, arrow: null };

  const vertical = side === 'top' || side === 'bottom';
  const direction = side === 'top' || side === 'left' ? -1 : 1;
  const middle = vertical ? (outline.left + outline.right) / 2 : (outline.top + outline.bottom) / 2;
  const crossMin = vertical ? bounds.left : bounds.top;
  const crossMax = vertical ? bounds.right : bounds.bottom;
  if (crossMax - crossMin < 16) return { outline, arrow: null };
  const center = Math.max(crossMin + 8, Math.min(crossMax - 8, middle));
  const axis = outline[side];
  const point = (depth: number, cross: number) => vertical
    ? { x: center + cross, y: axis + direction * depth }
    : { x: axis + direction * depth, y: center + cross };

  return { outline, arrow: { side, tip: point(4, 0), tail: point(18, 0), wingA: point(10, -5), wingB: point(10, 5) } };
}
