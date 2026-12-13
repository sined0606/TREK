import type { CollectionTourItem, CollectionTourMapLine } from '@trek/shared';
import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { collectionToursRepo } from '../../../repo/collectionToursRepo';
import { useCollectionTourStore, watchCollectionTours } from '../../../store/collectionTourStore';
import { tourMapLayer, type CollectionTourMapLayer } from './collectionTourMap';
import { useCollectionTourTakeOver } from './useCollectionTourTakeOver';

/** The lines read for one state of the list, so a newer list never shows an older answer. */
interface LinesAnswer {
  key: string;
  lines: CollectionTourMapLine[];
}

/**
 * #2937: the tours a collection keeps, beside its places. A kept tour is a
 * place of the list (its pin stands at its start); this adds what the tour
 * has beyond the place: its facts for the list's rows and the place's view,
 * read by the place's id, and its line on the map. The facts are read when a
 * list opens and again while its members change it; the lines once the facts
 * are there and whenever a tour with a line joins or leaves. The take-over
 * into a trip opens from the place's view. Nothing on "All saved", while the
 * Tours addon is off or offline: the facts live online only, and a row falls
 * back to the place it also is. Desktop and phone both read from here.
 */
export function useCollectionTourMap(collectionId: number | null) {
  const { tours, status, shownFor } = useCollectionTourStore(
    useShallow((state) => ({ tours: state.tours, status: state.status, shownFor: state.collectionId }))
  );
  // Only ever opened from a place of this list, so the stand-in id on "All saved" is never asked about.
  const takeOver = useCollectionTourTakeOver(collectionId ?? 0);
  const [answer, setAnswer] = useState<LinesAnswer | null>(null);

  useEffect(() => {
    if (collectionId === null) return undefined;
    void useCollectionTourStore.getState().load(collectionId);
    return watchCollectionTours();
  }, [collectionId]);

  const ready = collectionId !== null && shownFor === collectionId && status === 'ready';
  const withLine = ready ? tours.filter((tour) => tour.has_line).map((tour) => tour.id) : [];
  const key = withLine.length > 0 ? `${collectionId}:${[...withLine].sort((a, b) => a - b).join(',')}` : null;

  useEffect(() => {
    if (key === null || collectionId === null) return undefined;
    const controller = new AbortController();
    collectionToursRepo
      .mapLines(collectionId, controller.signal)
      .then(({ tours: lines }) => setAnswer({ key, lines }))
      .catch(() => {
        // The lines only adorn the map; a failed read leaves it with the places alone, as before.
        if (!controller.signal.aborted) setAnswer({ key, lines: [] });
      });
    return () => controller.abort();
  }, [collectionId, key]);

  const lines = answer !== null && answer.key === key ? answer.lines : null;
  // The shapes keep their identity between renders, so the map redraws its lines only when they change.
  const layer = useMemo<CollectionTourMapLayer | null>(
    () => (lines && lines.length > 0 ? tourMapLayer(lines) : null),
    [lines]
  );
  const byPlace = useMemo(
    () => new Map<number, CollectionTourItem>(ready ? tours.map((tour) => [tour.id, tour]) : []),
    [ready, tours]
  );

  return {
    layer,
    takeOver,
    /** The kept tour a place of the open list is, or null for a plain place or while the facts are not there. */
    keptTourOf: (placeId: number | null | undefined) => (placeId == null ? null : (byPlace.get(placeId) ?? null)),
  };
}
