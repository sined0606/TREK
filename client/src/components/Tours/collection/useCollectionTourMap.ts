import type { CollectionTourMapLine } from '@trek/shared';
import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useTranslation } from '../../../i18n';
import { collectionToursRepo } from '../../../repo/collectionToursRepo';
import { useCollectionTourStore } from '../../../store/collectionTourStore';
import { tourIdOfStartPin, tourMapShapes, type CollectionTourMapLayer } from './collectionTourMap';
import { useCollectionTourTakeOver } from './useCollectionTourTakeOver';

/** The lines read for one state of the list, so a newer list never shows an older answer. */
interface LinesAnswer {
  key: string;
  lines: CollectionTourMapLine[];
}

/**
 * #2937: the tours a collection keeps, drawn on its map. Each kept tour with
 * a line shows that line and a pin at its start; the pin opens the same
 * take-over the tour's row in the list opens. The lines are read once the list
 * of kept tours is there, and again whenever a tour joins or leaves it, so the
 * map follows the list (and with it the other members' changes). Nothing is
 * drawn on "All saved", while the Tours addon is off or offline: the tours
 * live online only. Desktop and phone both draw from here.
 */
export function useCollectionTourMap(collectionId: number | null) {
  const { t } = useTranslation();
  const { tours, status, shownFor } = useCollectionTourStore(
    useShallow((state) => ({ tours: state.tours, status: state.status, shownFor: state.collectionId }))
  );
  // Only ever opened from a pin of this list, so the stand-in id on "All saved" is never asked about.
  const takeOver = useCollectionTourTakeOver(collectionId ?? 0);
  const [answer, setAnswer] = useState<LinesAnswer | null>(null);

  // The full map can be open without the list that reads the kept tours, so it asks for them itself.
  useEffect(() => {
    if (collectionId === null || useCollectionTourStore.getState().collectionId === collectionId) return;
    void useCollectionTourStore.getState().load(collectionId);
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
  const shapes = useMemo(
    () => (lines && lines.length > 0 ? tourMapShapes(lines, (type) => t(`tourTypes.${type}`)) : null),
    [lines, t]
  );
  const layer: CollectionTourMapLayer | null = shapes && {
    ...shapes,
    onOpenStart: (pinId) => {
      const id = tourIdOfStartPin(pinId);
      const tour = tours.find((candidate) => candidate.id === id);
      if (tour) takeOver.show(tour);
    },
  };

  return { layer, takeOver };
}
