import { decodeJson } from '../../utils/json-column';
import type { CollectionTours } from '../entities/CollectionTours.entity';
import { COLLECTION_TOUR_WAYPOINTS } from '../json-columns';
import type { DB } from '../kysely/db';
import type { TourWaypointRow } from './TourWaypoints.repository';
import { TrekRepository } from './_shared/trek-repository';
import { wrapOptionalLongitude } from '@trek/shared';

/**
 * LIB-03: a tour kept in a collection, every column as stored but its control
 * points, which come decoded in route order, and the name of who saved it
 * (null once that account is gone). A kept tour is a place of its list with a
 * tour facet, as a tour in a trip is: `id` is that place's id, and the name,
 * description, website, line, saver and time come from the place.
 */
export interface CollectionTourRow {
  id: number;
  collection_id: number;
  saved_by: number | null;
  saved_by_name: string | null;
  name: string;
  description: string | null;
  website: string | null;
  route_geometry: string | null;
  waypoints: TourWaypointRow[];
  tour_type: string;
  distance: number | null;
  elevation_gain: number | null;
  elevation_loss: number | null;
  duration: number | null;
  planned_duration_minutes: number | null;
  break_additional_minutes: number | null;
  difficulty: string | null;
  wanderer_ref: string | null;
  match_confidence: number | null;
  max_hiking_difficulty: number | null;
  bike_profile: string | null;
  run_profile: string | null;
  run_pace_seconds_per_km: number | null;
  ski_discipline: string | null;
  ski_technique: string | null;
  /** A ski tour's piste router options and build as JSON text, as the tour it was saved from kept them. */
  ski_options: string | null;
  boat_type: string | null;
  water_context: string | null;
  paddle_speed_kmh: number | null;
  portage_speed_kmh: number | null;
  paddle_lake_style: string | null;
  track_marks: string | null;
  hiking_preferences: string | null;
  origin: string;
  origin_file_name: string | null;
  track_started_at: string | null;
  track_ended_at: string | null;
  /** The trip and tour it was saved from, as they were called then; null for one that came from no trip. */
  source_trip_title: string | null;
  source_tour_name: string | null;
  created_at: string;
}

/**
 * What saving a tour into a collection writes: the whole snapshot, written
 * once and never changed, its points already encoded for their column
 * (`COLLECTION_TOUR_WAYPOINTS`) by the service that built them, and where its
 * place stands: the tour's start, or nowhere when it has none.
 */
export type CollectionTourInsert = Omit<CollectionTourRow, 'id' | 'saved_by_name' | 'created_at' | 'waypoints'> & {
  waypoints: string;
  lat: number | null;
  lng: number | null;
};

/** The columns of a kept tour that are its place's. */
type KeptTourPlaceColumns =
  'collection_id' | 'saved_by' | 'name' | 'description' | 'website' | 'route_geometry' | 'lat' | 'lng';

/** A trip a kept tour could be taken into, with its owner for the permission check. */
interface CollectionTourTargetRow {
  id: number;
  user_id: number;
  title: string;
  start_date: string | null;
  end_date: string | null;
}

type CollectionToursKyselyDB = Pick<DB, 'collection_tours' | 'collection_places' | 'collections' | 'users' | 'trips'>;

/**
 * `collection_tours` (LIB-03): whole tours kept in a collection, apart from
 * any trip. Each is the tour facet of a place of its list
 * (`collection_place_id`, as `tours.place_id` is a trip place's), written
 * whole when a tour is saved and only ever read afterwards; it goes with its
 * place, and the place with its collection.
 */
export class CollectionToursRepository extends TrekRepository<CollectionTours> {
  private db() {
    return this.kysely<CollectionToursKyselyDB>();
  }

  /** The shared SELECT of {@link listForCollection} and {@link findInCollection}. */
  private rowQuery() {
    return this.db()
      .selectFrom('collection_tours as ct')
      .innerJoin('collection_places as cp', 'cp.id', 'ct.collection_place_id')
      .leftJoin('users as u', 'u.id', 'cp.saved_by')
      .selectAll('ct')
      .select([
        'cp.id as id',
        'cp.collection_id as collection_id',
        'cp.saved_by as saved_by',
        'cp.name as name',
        'cp.description as description',
        'cp.website as website',
        'cp.route_geometry as route_geometry',
        'cp.created_at as created_at',
        'u.username as saved_by_name',
      ]);
  }

  /** CT1: the tours kept in one collection, the newest first; the id breaks ties inside one second. */
  async listForCollection(collection_id: number): Promise<CollectionTourRow[]> {
    const rows = await this.rowQuery()
      .where('cp.collection_id', '=', collection_id)
      .orderBy('cp.created_at', 'desc')
      .orderBy('cp.id', 'desc')
      .execute();
    return rows.map(readRow);
  }

  /** CT2: one kept tour, undefined unless it is in that collection. */
  async findInCollection(collection_id: number, id: number): Promise<CollectionTourRow | undefined> {
    const row = await this.rowQuery()
      .where('cp.collection_id', '=', collection_id)
      .where('cp.id', '=', id)
      .executeTakeFirst();
    return row ? readRow(row) : undefined;
  }

  /**
   * CT3: keeps a snapshot in a collection and answers its id, the id of the
   * place it is. The place is the list owner's, as every saved place is, an
   * idea, and stands after the list's other places; run it inside the
   * caller's unit of work, so the position read and both rows are one write.
   */
  async insertSnapshot(row: CollectionTourInsert): Promise<number> {
    const { collection_id, saved_by, name, description, website, route_geometry, lat, lng, ...facet } = row;
    const place: Pick<CollectionTourInsert, KeptTourPlaceColumns> = {
      collection_id,
      saved_by,
      name,
      description,
      website,
      route_geometry,
      lat,
      lng: wrapOptionalLongitude(lng),
    };
    const inserted = await this.db()
      .insertInto('collection_places')
      .values((eb) => ({
        ...place,
        owner_id: eb.selectFrom('collections').select('owner_id').where('id', '=', collection_id),
        status: 'idea',
        sort_order: eb
          .selectFrom('collection_places')
          .select((sub) => sub(sub.fn.coalesce(sub.fn.max('sort_order'), sub.val(-1)), '+', 1).as('next'))
          .where('collection_id', '=', collection_id),
      }))
      .returning('id')
      .executeTakeFirstOrThrow();
    await this.db()
      .insertInto('collection_tours')
      .values({ ...facet, collection_place_id: inserted.id })
      .execute();
    return inserted.id;
  }

  /** CT4: removes a kept tour from its collection with the place it is; false when it was not there. */
  async deleteInCollection(collection_id: number, id: number): Promise<boolean> {
    const result = await this.db()
      .deleteFrom('collection_places')
      .where('collection_id', '=', collection_id)
      .where('id', '=', id)
      .where((eb) =>
        eb.exists(
          eb
            .selectFrom('collection_tours')
            .select('collection_place_id')
            .whereRef('collection_place_id', '=', 'collection_places.id'),
        ),
      )
      .executeTakeFirst();
    return Number(result.numDeletedRows) > 0;
  }

  /** CT5: the given trips with their owner, title and dates, in no particular order; the caller orders them. */
  async targetTrips(trip_ids: readonly number[]): Promise<CollectionTourTargetRow[]> {
    if (trip_ids.length === 0) return [];
    return await this.db()
      .selectFrom('trips as t')
      .select(['t.id', 't.user_id', 't.title', 't.start_date', 't.end_date'])
      .where('t.id', 'in', [...trip_ids])
      .execute();
  }
}

/** A stored row as callers read it: its points decoded, a broken list read as none and logged. */
function readRow(
  row: Omit<CollectionTourRow, 'waypoints' | 'created_at'> & { waypoints: string; created_at: string | null },
): CollectionTourRow {
  return {
    ...row,
    // The place's time, which a place always gets on insert.
    created_at: row.created_at ?? '',
    waypoints: decodeJson(COLLECTION_TOUR_WAYPOINTS, row.waypoints, `collection tour ${row.id}`),
  };
}
