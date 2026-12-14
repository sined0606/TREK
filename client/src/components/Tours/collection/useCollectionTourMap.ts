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

/** Every list's lines, read side by side: the map shows them together. */
async function readLines(collectionIds: number[], signal: AbortSignal): Promise<CollectionTourMapLine[]> {
  const answers = await Promise.all(collectionIds.map((id) => collectionToursRepo.mapLines(id, signal)));
  return answers.flatMap((answer) => answer.tours);
}

/**
 * #2937: the tours the open lists keep, beside their places: one list, or on
 * "All saved" every list it shows a kept tour of. A kept tour is a place of
 * its list (its pin stands at its start); this adds what the tour has beyond
 * the place: its facts for the rows and the place's view, read by the place's
 * id, and its line on the map. The facts are read when the lists open and
 * again while their members change them; the lines once the facts are there
 * and whenever a tour with a line joins or leaves. The take-over into a trip
 * opens from the place's view. Nothing while the Tours addon is off or
 * offline: the facts live online only, and a row falls back to the place it
 * also is. Desktop and phone both read from here.
 */
export function useCollectionTourMap(collectionIds: readonly number[]) {
  const { tours, status, shownFor } = useCollectionTourStore(
    useShallow((state) => ({ tours: state.tours, status: state.status, shownFor: state.collectionIds }))
  );
  const takeOver = useCollectionTourTakeOver();
  const [answer, setAnswer] = useState<LinesAnswer | null>(null);
  const wanted = [...new Set(collectionIds)].sort((a, b) => a - b);
  const wantedKey = wanted.join(',');

  useEffect(() => {
    if (wantedKey === '') return undefined;
    void useCollectionTourStore.getState().load(wantedKey.split(',').map(Number));
    return watchCollectionTours();
  }, [wantedKey]);

  const ready = wantedKey !== '' && shownFor.join(',') === wantedKey && status === 'ready';
  const withLine = ready ? tours.filter((tour) => tour.has_line).map((tour) => tour.id) : [];
  const key = withLine.length > 0 ? `${wantedKey}:${[...withLine].sort((a, b) => a - b).join(',')}` : null;

  useEffect(() => {
    if (key === null) return undefined;
    const controller = new AbortController();
    readLines(wantedKey.split(',').map(Number), controller.signal)
      .then((lines) => setAnswer({ key, lines }))
      .catch(() => {
        // The lines only adorn the map; a failed read leaves it with the places alone, as before.
        if (!controller.signal.aborted) setAnswer({ key, lines: [] });
      });
    return () => controller.abort();
  }, [wantedKey, key]);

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
    /** The kept tour a place of the open lists is, or null for a plain place or while the facts are not there. */
    keptTourOf: (placeId: number | null | undefined) => (placeId == null ? null : (byPlace.get(placeId) ?? null)),
  };
}
