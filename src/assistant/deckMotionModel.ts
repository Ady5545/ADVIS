export type DrawableBox = { x: number; y: number; width: number; height: number };

function isVisibleBox(box: DrawableBox | null): box is DrawableBox {
  return !!box && Number.isFinite(box.x) && Number.isFinite(box.y) &&
    Number.isFinite(box.width) && Number.isFinite(box.height) && box.width > 0 && box.height > 0;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** A distant opener hints at direction without shrinking the destination to a dot. */
export function panelDeparture(source: DrawableBox | null, target: DrawableBox) {
  if (!isVisibleBox(target)) return null;
  if (!isVisibleBox(source)) return { x: 0, y: 10, scale: 0.985 };
  const center = (start: number, extent: number) => start + extent / 2;
  const x = center(source.x, source.width) - center(target.x, target.width);
  const y = center(source.y, source.height) - center(target.y, target.height);
  return {
    x: Math.round(clamp(x * 0.2, -40, 40)),
    y: Math.round(clamp(y * 0.2, -42, 42)),
    scale: clamp(Math.min(source.width / target.width, source.height / target.height), 0.965, 0.99),
  };
}

export type DeckPanel = 'mission' | 'palette' | 'workspace';
export type DeckSurfaces = { mission: boolean; palette: boolean; view: string };
export function justOpened(prior: DeckSurfaces, current: DeckSurfaces): DeckPanel | null {
  if (current.palette && !prior.palette) return 'palette';
  if (current.mission && !prior.mission) return 'mission';
  if (current.view !== prior.view && current.view !== 'home') return 'workspace';
  return null;
}
