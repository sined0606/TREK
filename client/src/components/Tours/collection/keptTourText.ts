import type { CollectionTourItem } from '@trek/shared';

/**
 * Where a kept tour came from and who kept it, as one tooltip. A tour that
 * came from no trip names no source; with neither, the text is empty.
 */
export function sourceText(tour: CollectionTourItem, t: (key: string, params?: Record<string, unknown>) => string) {
  const parts = [
    tour.source ? t('tours.collection.source', { tour: tour.source.tourName, trip: tour.source.tripTitle }) : null,
    tour.saved_by ? t('tours.collection.keptBy', { name: tour.saved_by }) : null,
  ];
  return parts.filter((part) => part !== null).join('. ');
}
