import { useEffect, useRef } from 'react';
import { alongShortestArc, type ViewportPadding } from '../../utils/mapViewport';

/** The bounds a MapLibre/Mapbox map frames: grown point by point, as [lng, lat]. */
interface FrameBounds {
  extend: (lngLat: [number, number]) => unknown;
}

/** The part of a MapLibre/Mapbox map the focus frame drives. */
interface FocusFrameMap {
  fitBounds: (bounds: FrameBounds, options: Record<string, unknown>) => unknown;
}

interface FocusFrameOptions {
  mapRef: { readonly current: FocusFrameMap | null | undefined };
  /** The map engine's own bounds, so the frame is built in the map's coordinates. */
  newBounds: () => FrameBounds;
  focusPoints: [number, number][] | null | undefined;
  /** A new key frames again; the same key leaves a map the user moved alone. */
  focusKey: string | number | undefined;
  /** The caller's own margin; without it the map's padding for its panels. */
  fitPadding: ViewportPadding | undefined;
  paddingOpts: ViewportPadding;
  enableMapbox3d: boolean;
  /** False while the map is built: a frame handed over then is where it opens, with no flight in. */
  mapReady: boolean;
  /** Called as the frame is fitted, so a day fit still waiting on its route does not overwrite it. */
  onFrame: () => void;
}

/**
 * Frame whatever the caller handed over. Nothing happens when it empties, so closing the
 * picker leaves the map where the user left it rather than snapping back.
 *
 * The frame is remembered per map, not per component: a map built anew (React's double
 * run in development, a style or quality switch) opens on the world view, so it is framed
 * again once it has loaded, though the key has not changed (#2937). A frame without a key
 * is fitted whenever it or its margin changes, and the load alone does not fit it again.
 */
export function useFocusFrameGL({
  mapRef,
  newBounds,
  focusPoints,
  focusKey,
  fitPadding,
  paddingOpts,
  enableMapbox3d,
  mapReady,
  onFrame,
}: FocusFrameOptions): void {
  // The caller's padding as a value, so a parent that builds the object inline on every
  // render does not move the camera each time it renders.
  const fitPaddingKey = fitPadding
    ? [fitPadding.top, fitPadding.right, fitPadding.bottom, fitPadding.left].join(' ')
    : '';
  const framedMapRef = useRef<FocusFrameMap | null>(null);
  const prevFocusKeyRef = useRef(focusKey);
  const prevFocusPointsRef = useRef(focusPoints);
  const prevFitPaddingKeyRef = useRef(fitPaddingKey);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusPoints?.length) return;
    const freshMap = framedMapRef.current !== map;
    if (focusKey !== undefined) {
      const shouldFit = freshMap || focusKey !== prevFocusKeyRef.current;
      prevFocusKeyRef.current = focusKey;
      if (!shouldFit) return;
    } else if (
      !freshMap &&
      focusPoints === prevFocusPointsRef.current &&
      fitPaddingKey === prevFitPaddingKeyRef.current
    ) {
      return;
    }
    framedMapRef.current = map;
    prevFocusPointsRef.current = focusPoints;
    prevFitPaddingKeyRef.current = fitPaddingKey;
    const bounds = newBounds();
    alongShortestArc(focusPoints).forEach(([lat, lng]) => bounds.extend([lng, lat]));
    onFrame();
    try {
      map.fitBounds(bounds, {
        padding: fitPadding ?? paddingOpts,
        maxZoom: 15,
        pitch: enableMapbox3d ? 45 : 0,
        duration: mapReady ? 400 : 0,
      });
    } catch {
      // A map torn down in the same frame has nothing left to fit.
    }
  }, [focusPoints, focusKey, fitPaddingKey, mapReady]); // eslint-disable-line react-hooks/exhaustive-deps
}
