import { useMemo } from 'react';
import { useHighlightedRoute } from '../../components/Tours/bike/useHighlightedRoute';
import { usePaddlePaint } from '../../components/Tours/paddle/paddlePaint';
import { useTrackPortageParts } from '../../components/Tours/paddle/useTrackPortageParts';
import { useLegVariantLines } from '../../components/Tours/planner/legVariantPaint';
import { tourRouteStyle } from '../../components/Tours/planner/tourRouteStyle';
import { useWalkRoutePaint } from '../../components/Tours/walk/walkRoutePaint';
import { offeredWaysOf } from './tourMapFocus';
import type { useTourWorkspace } from './useTourWorkspace';

type Workspace = ReturnType<typeof useTourWorkspace>;

/**
 * The lines the tour map draws for the tour in view, derived from the planner alone so
 * every page with a tour editor draws them the same way: the route in its parts, which
 * stretches are walked and their colours, the ways on offer and the highlighted stretch.
 */
export function useTourMapLines(
  tourPlanner: Workspace['tourPlanner'],
  wanderer: { open: boolean; line: Workspace['wandererBrowser']['line'] },
  conversion: { line: Workspace['tourConversion']['line'] }
) {
  const trackParts = useTrackPortageParts(tourPlanner);
  const route = useMemo<[number, number][][] | null>(() => {
    if (wanderer.open) return wanderer.line ? [wanderer.line] : null;
    if (tourPlanner.mode.type === 'view-gpx') {
      const coordinates = tourPlanner.readOnlyGpxAnalysis?.routeCoordinates;
      if (!coordinates?.length) return null;
      // While an editable version is previewed, the import (dashed) and the suggestion side by side.
      if (conversion.line) return [coordinates, conversion.line];
      // A paddle track with portages marked on it: the carried stretches as their own lines.
      return trackParts ? trackParts.map((part) => part.coordinates) : [coordinates];
    }
    if (tourPlanner.mode.type === 'new-draft' || tourPlanner.mode.type === 'edit-saved') {
      // Routed and hand-drawn stretches as their own lines, so the map can tell them apart.
      if (tourPlanner.routeParts?.length) return tourPlanner.routeParts.map((part) => part.coordinates);
      return tourPlanner.route ? [tourPlanner.route] : null;
    }
    return null;
  }, [
    wanderer.open,
    wanderer.line,
    tourPlanner.mode.type,
    tourPlanner.readOnlyGpxAnalysis?.routeCoordinates,
    tourPlanner.route,
    tourPlanner.routeParts,
    conversion.line,
    trackParts,
  ]);
  const editingRoute = tourPlanner.mode.type === 'new-draft' || tourPlanner.mode.type === 'edit-saved';
  // What no router planned is dotted; a paddle tour's portages brown, whitewater amber, gaps red, a walk's ferry blue.
  const paddlePaint = usePaddlePaint();
  const walkPaint = useWalkRoutePaint();
  // CW-12: a walk kept from before a leg no way joins no longer stands for its stations: greyed, not hidden.
  const staleRoute = editingRoute && !tourPlanner.routeCurrent && tourPlanner.error === 'walk-gap';
  const partStyle = tourRouteStyle(
    !wanderer.open && editingRoute ? tourPlanner.routeParts : !conversion.line ? trackParts : null,
    tourPlanner.isPaddle || !!trackParts,
    {
      portage: paddlePaint.portage,
      rapids: paddlePaint.rapids,
      gap: paddlePaint.gap,
      casing: paddlePaint.disc,
      ...walkPaint,
    },
    staleRoute
  );
  const routeWalking = partStyle.walking ?? (route && route.length === 2 && conversion.line ? [true, false] : null);
  // BIK-01 to BIK-05 and MAP-03: the stretches a tour's card points at, over the tour's own line,
  // the one being edited or an import being viewed, never over a preview beside it.
  const ownLine = editingRoute || (tourPlanner.mode.type === 'view-gpx' && !conversion.line);
  const highlighted = useHighlightedRoute(ownLine && !wanderer.open, route, routeWalking, partStyle.colors);
  // RTE-02, RTE-03: the ways of a section being compared, or the round hikes offered, over the route being edited.
  const offered = offeredWaysOf(tourPlanner, editingRoute && !wanderer.open);
  const drawn = useLegVariantLines(
    highlighted.route,
    highlighted.walking,
    highlighted.colors,
    offered.ways,
    offered.focus
  );
  return { drawn, offered };
}
