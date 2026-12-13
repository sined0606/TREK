/**
 * PLC-18: the bookings and tours a place names, and the tours a list keeps
 * for a saved place to name, seeded through the ORM like the app writes them.
 */
import { CollectionPlaces } from '../../../src/db/entities/CollectionPlaces.entity';
import { CollectionTours } from '../../../src/db/entities/CollectionTours.entity';
import { Collections } from '../../../src/db/entities/Collections.entity';
import { PlaceActivityLinks } from '../../../src/db/entities/PlaceActivityLinks.entity';
import { makeCollectionPlace, type CollectionPlaceRow } from './collections';
import type { FactoryOrm } from './context';
import { createRow, findRow, insertRow } from './rows';
import type { EntityDTO, EntityData } from '@mikro-orm/core';

/** A kept tour as the tests read it: its place (`id` is the place's) with its tour facet. */
export type KeptTourRow = CollectionPlaceRow &
  Omit<EntityDTO<CollectionTours>, 'collectionPlace' | 'collection_place_id'>;
export type PlaceActivityLinkRow = EntityDTO<PlaceActivityLinks>;

/**
 * A hike kept in the list `collectionId`, with no line and no points: a place
 * of the list owned by the list's owner, as every saved place is, with its
 * tour facet (#2937). `place` overrides the place, `tour` the facet.
 */
export async function makeKeptTour(
  orm: FactoryOrm,
  collectionId: number,
  { tour = {}, ...place }: EntityData<CollectionPlaces> & { tour?: EntityData<CollectionTours> } = {},
): Promise<KeptTourRow> {
  const list = await findRow(orm, Collections, { id: collectionId });
  if (!list) throw new Error(`makeKeptTour: no list ${collectionId}`);
  const saved = await makeCollectionPlace(orm, collectionId, list.owner_id, { name: 'Kept ridge', ...place });
  await insertRow(
    orm,
    CollectionTours,
    {
      collectionPlace: saved.id,
      waypoints: '[]',
      tourTypeRef: 'hike',
      origin: 'trek',
      source_trip_title: 'Alps',
      source_tour_name: 'Ridge',
    },
    tour,
  );
  const facet = await findRow(orm, CollectionTours, { collectionPlace: saved.id });
  if (!facet) throw new Error(`makeKeptTour: no tour facet for place ${saved.id}`);
  const { collectionPlace: _place, collection_place_id: _id, ...facts } = facet;
  return { ...facts, ...saved };
}

/** A link of a trip place to a booking or a tour (its place), or of a saved place to a kept tour. */
export function linkPlaceActivity(
  orm: FactoryOrm,
  link:
    | { place: number; reservation: number }
    | { place: number; tourPlace: number }
    | { collectionPlace: number; collectionTour: number },
  linkedBy: number | null = null,
): Promise<PlaceActivityLinkRow> {
  return createRow(orm, PlaceActivityLinks, { ...link, linkedByRef: linkedBy });
}
