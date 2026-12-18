import { COLLECTION_TOUR_WAYPOINTS } from '../../db/json-columns';
import type {
  CollectionTourInsert,
  CollectionTourRow,
  KeptTourRouteWrite,
} from '../../db/repositories/CollectionTours.repository';
import type { TourWaypointRow } from '../../db/repositories/TourWaypoints.repository';
import type { TourListRow } from '../../db/repositories/Tours.repository';
import { encodeJson } from '../../utils/json-column';
import { copiedColumns, copyStart, type TakenOverFrom, type TourCopySource } from './tour-copy.helpers';
import { tourItemOf } from './tour-item.helpers';
import { keyedWaypoints } from './tour-write.helpers';
import { parseRouteGeometry, thinnedLine } from './tours.helpers';
import type { TourRouteWrite } from './tours.service';
import {
  COLLECTION_TOUR_MAP_POINTS,
  COLLECTION_TOUR_PREVIEW_POINTS,
  walkStationFacts,
  type BikeProfile,
  type CollectionTourItem,
  type CollectionTourMapLine,
  type CollectionTourPoint,
  type RunProfile,
  type SkiDiscipline,
  type SkiTechnique,
  type TourCreateResponse,
  type TourOrigin,
  type TourTypeKey,
} from '@trek/shared';

/** MDT-01: a kept multi-day tour's stages, one more than the stops that end one, as the trip's list counts them. */
function keptStageCount(row: Pick<CollectionTourRow, 'waypoints'>): number | null {
  const ends = row.waypoints.filter((point) => point.stage_end === true).length;
  return ends > 0 ? ends + 1 : null;
}

/** The trip and tour a kept tour was saved from, as they were called then; undefined for one that came from no trip. */
export function keptTourOrigin(
  row: Pick<CollectionTourRow, 'source_trip_title' | 'source_tour_name'>,
): TakenOverFrom | undefined {
  return row.source_trip_title !== null && row.source_tour_name !== null
    ? { tripTitle: row.source_trip_title, tourName: row.source_tour_name }
    : undefined;
}

/**
 * LIB-03: a kept tour as the collection lists it, its measures as they were
 * saved, null staying null, with what the trip's list shows of its type (the
 * ski discipline, the run's pace, the bike profile, the stages), so a kept tour looks as it did in the trip it came from.
 */
export function keptTourItem(row: CollectionTourRow): CollectionTourItem {
  return {
    id: row.id,
    collection_id: row.collection_id,
    name: row.name,
    description: row.description,
    tour_type: row.tour_type as TourTypeKey,
    distance: row.distance,
    elevation_gain: row.elevation_gain,
    elevation_loss: row.elevation_loss,
    duration: row.duration,
    planned_duration_minutes: row.planned_duration_minutes,
    break_additional_minutes: row.break_additional_minutes,
    max_hiking_difficulty: row.max_hiking_difficulty,
    wanderer_ref: row.wanderer_ref,
    bike_profile: row.bike_profile as BikeProfile | null,
    run_profile: row.run_profile as RunProfile | null,
    run_pace_seconds_per_km: row.run_pace_seconds_per_km,
    ski_discipline: row.ski_discipline as SkiDiscipline | null,
    ski_technique: row.ski_technique as SkiTechnique | null,
    stage_count: keptStageCount(row),
    origin: row.origin as TourOrigin,
    has_line: row.route_geometry !== null,
    waypoint_count: row.waypoints.length,
    ...walkStationFacts(row.tour_type, row.waypoints),
    source: keptTourOrigin(row) ?? null,
    saved_by: row.saved_by_name,
    saved_at: row.created_at,
  };
}

/** The kept line thinned to at most `most` points (the preview's by default), as plain points. */
export function keptTourLine(
  row: Pick<CollectionTourRow, 'route_geometry'>,
  most: number = COLLECTION_TOUR_PREVIEW_POINTS,
): Array<[number, number]> {
  const line = parseRouteGeometry(row.route_geometry).map((point): [number, number] => [point[0], point[1]]);
  return thinnedLine(line, most);
}

/**
 * #2937: the kept tours of a collection as its map draws them, each line
 * thinned for drawing them all at once. A tour without a drawable line (a city
 * walk kept with its stations only, or a stored line that no longer parses)
 * has nothing to draw and is left out.
 */
export function keptTourMapLines(
  rows: ReadonlyArray<Pick<CollectionTourRow, 'id' | 'name' | 'tour_type' | 'route_geometry'>>,
): CollectionTourMapLine[] {
  return rows.flatMap((row) => {
    const line = keptTourLine(row, COLLECTION_TOUR_MAP_POINTS);
    return line.length > 0 ? [{ id: row.id, name: row.name, tour_type: row.tour_type as TourTypeKey, line }] : [];
  });
}

/** The kept control points in route order, as the preview names them. */
export function keptTourPoints(row: Pick<CollectionTourRow, 'waypoints'>): CollectionTourPoint[] {
  return [...row.waypoints]
    .sort((a, b) => a.sequence - b.sequence)
    .map((point) => ({ role: point.role, name: point.name ?? null, shaping: point.shaping === true }));
}

/**
 * What saving a tour into a collection keeps of it: the whole tour as its
 * copy model reads it, under the name chosen, and the trip and tour it came
 * from as they are called now. Its place stands where it starts, as a copied
 * tour's place does. A point standing for a place of the trip
 * stands for nothing outside it, so that link stays behind. The points are
 * checked against their column's shape as they are encoded; a point that
 * does not fit refuses the whole snapshot before anything is written. A tour
 * kept from no trip names none.
 */
export function keptTourSnapshot(
  source: TourCopySource,
  keep: { collectionId: number; userId: number; name: string; tripTitle: string | null },
): CollectionTourInsert {
  const { facet } = source;
  const start = copyStart(source);
  return {
    collection_id: keep.collectionId,
    lat: start ? start[0] : null,
    lng: start ? start[1] : null,
    saved_by: keep.userId,
    name: keep.name,
    description: source.description,
    website: source.website,
    route_geometry: source.route_geometry,
    waypoints: encodeKeptTourPoints(source.waypoints),
    ...copiedColumns(facet),
    origin_file_name: facet.origin_file_name,
    source_trip_title: keep.tripTitle,
    source_tour_name: keep.tripTitle === null ? null : source.name,
  };
}

/**
 * A kept tour's control points encoded for their column, each keeping the key
 * it has. A point standing for a place of a trip stands for nothing in a
 * list, so that link stays behind. The points are checked against the
 * column's shape as they are encoded; one that does not fit refuses the whole
 * write before anything is written.
 */
export function encodeKeptTourPoints(points: readonly TourWaypointRow[]): string {
  return encodeJson(
    COLLECTION_TOUR_WAYPOINTS,
    points.map((point) => ({ ...point, linked_place_id: null })),
  );
}

/**
 * A checked route write as an edit of a kept tour writes it, as a trip tour's
 * route write is written: its place takes the name, the start and the line,
 * and the description and website only when they were sent; its facet takes
 * the route fields and the points, each with its key. The columns the planner
 * does not set (the difficulty, the trail and its marks, where it came from,
 * the recorded times) are not part of it, so they stay as they are.
 */
export function keptTourRouteWrite({ input, start, fields }: TourRouteWrite): KeptTourRouteWrite {
  return {
    place: {
      name: input.name,
      lat: start[0],
      lng: start[1],
      route_geometry: input.route_geometry ? JSON.stringify(input.route_geometry) : null,
      description: input.description,
      website: input.website,
    },
    facet: { ...fields, waypoints: encodeKeptTourPoints(keyedWaypoints(input.waypoints)) },
  };
}

/**
 * A tour planned in a collection itself as the snapshot it is kept as, the
 * one a tour saved from a trip is kept as: the line, the fields and the
 * points of its checked route write, each point with its key, read as the
 * copy model reads a tour. TREK planned it, so nothing of a recording, an
 * import or another trip comes along, and it names no trip it came from.
 */
export function plannedTourSnapshot(
  write: TourRouteWrite,
  keep: { collectionId: number; userId: number },
): CollectionTourInsert {
  const { input, fields } = write;
  const source: TourCopySource = {
    place_id: null,
    name: input.name,
    description: input.description ?? null,
    website: input.website ?? null,
    route_geometry: input.route_geometry ? JSON.stringify(input.route_geometry) : null,
    facet: {
      ...fields,
      planned_duration_minutes: fields.planned_duration_minutes ?? null,
      break_additional_minutes: fields.break_additional_minutes ?? null,
      hiking_preferences: fields.hiking_preferences ?? null,
      difficulty: null,
      wanderer_ref: null,
      track_marks: null,
      origin: 'trek',
      track_started_at: null,
      track_ended_at: null,
      origin_file_name: null,
      taken_over_from_trip_title: null,
      taken_over_from_tour_name: null,
    },
    waypoints: keyedWaypoints(input.waypoints),
  };
  return keptTourSnapshot(source, { ...keep, name: input.name, tripTitle: null });
}

/**
 * A kept tour as the planner reads a saved tour of a trip: the list item a
 * trip's tour has, read off the kept row (its place's id, on no day, never
 * recorded, at the revision its edits in the list raised it to), and its
 * points as kept.
 */
export function keptTourAsDetail(row: CollectionTourRow): TourCreateResponse {
  const listed: TourListRow = {
    ...copiedColumns(row),
    place_id: row.id,
    name: row.name,
    description: row.description,
    website: row.website,
    derived_from_place_id: null,
    has_recorded_track: 0,
    planned: 0,
    has_waypoints: row.waypoints.length > 0 ? 1 : 0,
    route_missing: row.route_geometry === null ? 1 : 0,
    revision: row.revision,
    stage_ends: row.waypoints.filter((point) => point.stage_end === true).length,
  };
  return { tour: tourItemOf(listed, row.waypoints), waypoints: row.waypoints };
}

/**
 * A kept tour as a new tour of a trip is made from it, through the one copy
 * model. With its points left out it keeps its line as saved and takes no
 * points at all: none are made up from the line.
 */
export function keptTourCopySource(row: CollectionTourRow, includeWaypoints: boolean): TourCopySource {
  return {
    place_id: null,
    name: row.name,
    description: row.description,
    website: row.website,
    route_geometry: row.route_geometry,
    facet: {
      ...copiedColumns(row),
      origin_file_name: row.origin_file_name,
      taken_over_from_trip_title: row.source_trip_title,
      taken_over_from_tour_name: row.source_tour_name,
    },
    waypoints: includeWaypoints ? row.waypoints : [],
  };
}
