/**
 * The pure halves of LIB-03 and the copy model it shares with P2C-07 and
 * LIB-02: where a copy starts, what a kept tour shows and what a tour made
 * from it carries.
 */
import type { CollectionTourRow } from '../../../src/db/repositories/CollectionTours.repository';
import {
  encodeKeptTourPoints,
  keptTourAsDetail,
  keptTourCopySource,
  keptTourItem,
  keptTourLine,
  keptTourMapLines,
  keptTourOrigin,
  keptTourPoints,
  keptTourRouteWrite,
  keptTourSnapshot,
  plannedTourSnapshot,
} from '../../../src/nest/tours/collection-tours.helpers';
import { copiedFacet, copyStart } from '../../../src/nest/tours/tour-copy.helpers';
import { tourRouteFields } from '../../../src/nest/tours/tour-write.helpers';
import type { TourRouteWrite } from '../../../src/nest/tours/tours.service';
import { collectionTourPlanRequestSchema, type CollectionTourPlanInput } from '@trek/shared';

import { describe, expect, it } from 'vitest';

const row: CollectionTourRow = {
  id: 4,
  collection_id: 9,
  saved_by: 1,
  saved_by_name: 'owner',
  name: 'Ridge',
  description: null,
  website: 'https://example.test/ridge',
  route_geometry: '[[47,11,600],[47.02,11.02,630]]',
  waypoints: [
    { lat: 47.02, lng: 11.02, role: 'end', sequence: 2 },
    { lat: 47, lng: 11, role: 'start', sequence: 0 },
    { lat: 47.01, lng: 11.01, role: 'via', sequence: 1, name: 'Hut', shaping: true },
  ],
  tour_type: 'bike',
  distance: 12,
  elevation_gain: null,
  elevation_loss: null,
  duration: null,
  planned_duration_minutes: 120,
  break_additional_minutes: null,
  difficulty: null,
  wanderer_ref: null,
  match_confidence: 1,
  max_hiking_difficulty: null,
  bike_profile: 'gravel',
  run_profile: null,
  run_pace_seconds_per_km: null,
  ski_discipline: null,
  ski_technique: null,
  ski_options: null,
  boat_type: null,
  water_context: null,
  paddle_speed_kmh: null,
  portage_speed_kmh: null,
  paddle_lake_style: null,
  track_marks: null,
  hiking_preferences: null,
  origin: 'gpx',
  origin_file_name: 'ridge.gpx',
  track_started_at: null,
  track_ended_at: null,
  source_trip_title: 'Alps',
  source_tour_name: 'Ridge',
  revision: 3,
  created_at: '2026-10-20 10:00:00',
};

/** A tour planned in a list as the route write checks it, the way createPlanned hands it on. */
function plannedWrite(body: CollectionTourPlanInput): TourRouteWrite {
  const input = collectionTourPlanRequestSchema.parse(body);
  return { input, start: [46.99, 10.99, 590], fields: tourRouteFields(input) };
}

describe('collection tour helpers (LIB-03)', () => {
  it('LIB3-HLP-001: a copy starts at the line, a walk without one at its first station, nothing without either', () => {
    expect(copyStart({ route_geometry: '[[47,11,600],[48,12]]', waypoints: [] })).toEqual([47, 11]);
    expect(copyStart({ route_geometry: null, waypoints: [{ lat: 1, lng: 2, role: 'start', sequence: 0 }] })).toEqual([
      1, 2,
    ]);
    expect(copyStart({ route_geometry: null, waypoints: [] })).toBeUndefined();
    expect(copyStart({ route_geometry: '[]', waypoints: [] })).toBeUndefined();
  });

  it('LIB3-HLP-002: lists a kept tour as it was saved, unknown measures staying unknown', () => {
    expect(keptTourItem(row)).toMatchObject({
      id: 4,
      tour_type: 'bike',
      distance: 12,
      elevation_gain: null,
      origin: 'gpx',
      has_line: true,
      waypoint_count: 3,
      station_count: null,
      source: { tripTitle: 'Alps', tourName: 'Ridge' },
      saved_by: 'owner',
      saved_at: '2026-10-20 10:00:00',
    });
    expect(keptTourItem({ ...row, route_geometry: null }).has_line).toBe(false);
  });

  it('LIB3-HLP-007: a kept tour carries what the trip list shows of its type, and its stages', () => {
    expect(keptTourItem(row)).toMatchObject({
      bike_profile: 'gravel',
      ski_discipline: null,
      run_pace_seconds_per_km: null,
      stage_count: null,
    });
    const ski = {
      ...row,
      tour_type: 'ski',
      bike_profile: null,
      ski_discipline: 'cross_country',
      ski_technique: 'skating',
    };
    expect(keptTourItem(ski)).toMatchObject({ ski_discipline: 'cross_country', ski_technique: 'skating' });
    const run = { ...row, tour_type: 'run', bike_profile: null, run_profile: 'trail', run_pace_seconds_per_km: 360 };
    expect(keptTourItem(run)).toMatchObject({ run_profile: 'trail', run_pace_seconds_per_km: 360 });
    const snowshoe = { ...row, tour_type: 'ski', bike_profile: null, ski_discipline: 'snowshoe' };
    expect(keptTourItem(snowshoe)).toMatchObject({ tour_type: 'ski', ski_discipline: 'snowshoe', ski_technique: null });
    expect(keptTourItem(snowshoe)).not.toHaveProperty('winter_activity');
    const hutToHut = {
      ...row,
      waypoints: [
        { lat: 47, lng: 11, role: 'start' as const, sequence: 0 },
        { lat: 47.01, lng: 11.01, role: 'via' as const, sequence: 1, stage_end: true },
        { lat: 47.015, lng: 11.015, role: 'via' as const, sequence: 2, stage_end: true },
        { lat: 47.02, lng: 11.02, role: 'end' as const, sequence: 3 },
      ],
    };
    expect(keptTourItem(hutToHut).stage_count).toBe(3);
  });

  it('LIB3-HLP-003: shows the points in route order and the line thinned for drawing', () => {
    expect(keptTourPoints(row)).toEqual([
      { role: 'start', name: null, shaping: false },
      { role: 'via', name: 'Hut', shaping: true },
      { role: 'end', name: null, shaping: false },
    ]);
    expect(keptTourLine(row)).toEqual([
      [47, 11],
      [47.02, 11.02],
    ]);
    const long = JSON.stringify(Array.from({ length: 900 }, (_, i) => [47 + i / 1000, 11]));
    expect(keptTourLine({ route_geometry: long })).toHaveLength(400);
    expect(keptTourLine({ route_geometry: null })).toEqual([]);
  });

  it("LIB3-HLP-008: the map draws every kept tour with a line, each thinned to the map's share (#2937)", () => {
    const long = JSON.stringify(Array.from({ length: 900 }, (_, i) => [47 + i / 1000, 11]));
    const lines = keptTourMapLines([
      row,
      { id: 5, name: 'Old town', tour_type: 'walk', route_geometry: null },
      { id: 6, name: 'Long', tour_type: 'hike', route_geometry: long },
      { id: 7, name: 'Broken', tour_type: 'hike', route_geometry: '{not json' },
    ]);
    expect(lines.map((line) => line.id)).toEqual([4, 6]);
    expect(lines[0]).toEqual({
      id: 4,
      name: 'Ridge',
      tour_type: 'bike',
      line: [
        [47, 11],
        [47.02, 11.02],
      ],
    });
    expect(lines[1]?.line).toHaveLength(150);
    expect(lines[1]?.line[0]).toEqual([47, 11]);
    expect(lines[1]?.line.at(-1)).toEqual([47.899, 11]);
  });

  it('LIB3-HLP-004: a tour made from it carries everything, its points only when asked for', () => {
    const withPoints = keptTourCopySource(row, true);
    expect(withPoints).toMatchObject({ place_id: null, name: 'Ridge', website: 'https://example.test/ridge' });
    expect(withPoints.waypoints).toHaveLength(3);
    expect(keptTourCopySource(row, false).waypoints).toEqual([]);
    expect(keptTourCopySource(row, false).route_geometry).toBe(row.route_geometry);
    expect(copiedFacet(withPoints, 77, { derivedFrom: null, sameTrip: false })).toMatchObject({
      place_id: 77,
      tour_type: 'bike',
      bike_profile: 'gravel',
      planned_duration_minutes: 120,
      origin: 'gpx',
      origin_file_name: 'ridge.gpx',
      derived_from_place_id: null,
      taken_over_from_trip_title: 'Alps',
      taken_over_from_tour_name: 'Ridge',
    });
    expect(
      copiedFacet(withPoints, 77, {
        derivedFrom: null,
        sameTrip: false,
        takenOverFrom: { tripTitle: 'Coast', tourName: 'Cliffs' },
      }),
    ).toMatchObject({ taken_over_from_trip_title: 'Coast', taken_over_from_tour_name: 'Cliffs' });
  });

  it('LIB3-HLP-005: keeping one leaves its links to the trip behind and names where it came from', () => {
    const source = keptTourCopySource(
      {
        ...row,
        waypoints: [
          { lat: 47, lng: 11, role: 'start', sequence: 0, linked_place_id: 3 },
          { lat: 47.02, lng: 11.02, role: 'end', sequence: 1 },
        ],
      },
      true,
    );
    const snapshot = keptTourSnapshot(source, { collectionId: 9, userId: 1, name: 'Kept', tripTitle: 'Coast' });
    expect(snapshot).toMatchObject({
      collection_id: 9,
      saved_by: 1,
      name: 'Kept',
      bike_profile: 'gravel',
      origin_file_name: 'ridge.gpx',
      source_trip_title: 'Coast',
      source_tour_name: 'Ridge',
    });
    const kept = JSON.parse(snapshot.waypoints) as Array<{ linked_place_id?: number | null }>;
    expect(kept.map((point) => point.linked_place_id)).toEqual([null, null]);
  });

  it('LIB3-HLP-007: a kept ski tour keeps its piste router options and build, and a copy of it takes them along', () => {
    const skiOptions = JSON.stringify({ options: { max_difficulty: 'advanced' }, build: '2026-11-02' });
    const ski = { ...row, tour_type: 'ski', bike_profile: null, ski_discipline: 'alpine', ski_options: skiOptions };
    const snapshot = keptTourSnapshot(keptTourCopySource(ski, true), {
      collectionId: 9,
      userId: 1,
      name: 'Kept',
      tripTitle: 'Alps',
    });
    expect(snapshot).toMatchObject({ tour_type: 'ski', ski_discipline: 'alpine', ski_options: skiOptions });
    expect(keptTourCopySource(ski, false).facet.ski_options).toBe(skiOptions);
    expect(keptTourCopySource(row, false).facet.ski_options).toBeNull();
  });

  it('LIB3-HLP-008: a kept tour names its origin only when it came from a trip', () => {
    expect(keptTourOrigin(row)).toEqual({ tripTitle: 'Alps', tourName: 'Ridge' });
    expect(keptTourOrigin({ ...row, source_trip_title: null })).toBeUndefined();
    expect(keptTourOrigin({ ...row, source_tour_name: null })).toBeUndefined();
    expect(keptTourItem({ ...row, source_trip_title: null, source_tour_name: null }).source).toBeNull();
    const snapshot = keptTourSnapshot(keptTourCopySource(row, true), {
      collectionId: 9,
      userId: 1,
      name: 'Kept',
      tripTitle: null,
    });
    expect(snapshot).toMatchObject({ source_trip_title: null, source_tour_name: null });
  });

  it('LIB3-HLP-006: a point that is no control point refuses the whole snapshot', () => {
    const broken = keptTourCopySource({ ...row, waypoints: [{ lat: 147, lng: 11, role: 'start', sequence: 0 }] }, true);
    expect(() => keptTourSnapshot(broken, { collectionId: 9, userId: 1, name: 'Kept', tripTitle: 'Coast' })).toThrow();
  });

  it('LIB3-HLP-009: a tour planned in a list is kept from its route write as a saved tour is, from no trip', () => {
    const write = plannedWrite({
      name: 'Planned ridge',
      description: 'Over the saddle',
      route_geometry: [
        [46.99, 10.99, 590],
        [47.01, 11.01, 700],
        [47.02, 11.02, 650],
      ],
      waypoints: [
        { lat: 47, lng: 11, role: 'start', sequence: 0, key: 'kept-key' },
        { lat: 47.01, lng: 11.01, role: 'via', sequence: 1, name: 'Saddle' },
        { lat: 47.02, lng: 11.02, role: 'end', sequence: 2 },
      ],
      duration_seconds: 3600,
      planned_duration_minutes: 95,
    });
    const snapshot = plannedTourSnapshot(write, { collectionId: 9, userId: 1 });
    expect(snapshot).toMatchObject({
      collection_id: 9,
      saved_by: 1,
      name: 'Planned ridge',
      description: 'Over the saddle',
      website: null,
      route_geometry: JSON.stringify(write.input.route_geometry),
      // Its place stands where the line starts, not at the first point set.
      lat: 46.99,
      lng: 10.99,
      tour_type: 'hike',
      max_hiking_difficulty: 2,
      distance: write.fields.distance,
      elevation_gain: write.fields.elevation_gain,
      duration: 60,
      planned_duration_minutes: 95,
      break_additional_minutes: null,
      match_confidence: 1,
      hiking_preferences: null,
      difficulty: null,
      wanderer_ref: null,
      track_marks: null,
      origin: 'trek',
      origin_file_name: null,
      track_started_at: null,
      track_ended_at: null,
      source_trip_title: null,
      source_tour_name: null,
    });
    const points = JSON.parse(snapshot.waypoints) as Array<{ key?: string; name?: string; linked_place_id?: null }>;
    expect(points[0]?.key).toBe('kept-key');
    expect(points.every((point) => typeof point.key === 'string' && point.key.length > 0)).toBe(true);
    expect(new Set(points.map((point) => point.key)).size).toBe(3);
    expect(points.map((point) => point.linked_place_id)).toEqual([null, null, null]);
    expect(points[1]?.name).toBe('Saddle');
  });

  it('LIB3-HLP-010: a kept tour reads as the planner reads a saved tour, never planned or recorded, at its revision', () => {
    const detail = keptTourAsDetail(row);
    expect(detail.waypoints).toBe(row.waypoints);
    expect(detail.tour).toMatchObject({
      place_id: 4,
      name: 'Ridge',
      website: 'https://example.test/ridge',
      tour_type: 'bike',
      bike_profile: 'gravel',
      distance: 12,
      planned_duration_minutes: 120,
      origin: 'gpx',
      derived_from_place_id: null,
      planned: false,
      caution: false,
      has_recorded_track: false,
      has_waypoints: true,
      route_pending: false,
      revision: 3,
      stage_count: null,
    });
    // A walk kept with its stations only waits for its way to be planned; one without points has nothing to plan.
    const stations = keptTourAsDetail({ ...row, tour_type: 'walk', bike_profile: null, route_geometry: null });
    expect(stations.tour).toMatchObject({ has_waypoints: true, route_pending: true });
    const empty = keptTourAsDetail({ ...row, route_geometry: null, waypoints: [] });
    expect(empty.tour).toMatchObject({ has_waypoints: false, route_pending: false });
    const hutToHut = keptTourAsDetail({
      ...row,
      waypoints: [
        { lat: 47, lng: 11, role: 'start', sequence: 0 },
        { lat: 47.01, lng: 11.01, role: 'via', sequence: 1, stage_end: true },
        { lat: 47.015, lng: 11.015, role: 'via', sequence: 2, stage_end: true },
        { lat: 47.02, lng: 11.02, role: 'end', sequence: 3 },
      ],
    });
    expect(hutToHut.tour.stage_count).toBe(3);
  });
  it('LIB3-HLP-011: kept points are encoded with their keys and without a link to a place of a trip, checked as encoded', () => {
    const encoded = encodeKeptTourPoints([
      { lat: 47, lng: 11, role: 'start', sequence: 0, key: 'start-key', linked_place_id: 12 },
      { lat: 47.02, lng: 11.02, role: 'end', sequence: 1, key: 'end-key', name: 'Hut' },
    ]);
    expect(JSON.parse(encoded)).toEqual([
      { lat: 47, lng: 11, role: 'start', sequence: 0, key: 'start-key', linked_place_id: null },
      { lat: 47.02, lng: 11.02, role: 'end', sequence: 1, key: 'end-key', name: 'Hut', linked_place_id: null },
    ]);
    expect(() => encodeKeptTourPoints([{ lat: 147, lng: 11, role: 'start', sequence: 0 }])).toThrow();
  });

  it("LIB3-HLP-012: an edit in a list writes a route write as a trip tour's: the place, the route fields, keyed points", () => {
    const write = plannedWrite({
      name: 'Edited ridge',
      route_geometry: [
        [46.99, 10.99, 590],
        [47.01, 11.01, 700],
        [47.02, 11.02, 650],
      ],
      waypoints: [
        { lat: 47, lng: 11, role: 'start', sequence: 0, key: 'kept-key' },
        { lat: 47.02, lng: 11.02, role: 'end', sequence: 1 },
      ],
      max_hiking_difficulty: 4,
    });
    const { place, facet } = keptTourRouteWrite(write);
    expect(place).toEqual({
      name: 'Edited ridge',
      lat: 46.99,
      lng: 10.99,
      route_geometry: JSON.stringify(write.input.route_geometry),
      description: undefined,
      website: undefined,
    });
    expect(facet).toMatchObject({ ...write.fields, max_hiking_difficulty: 4 });
    // What the planner does not set is not part of the write, so it stays as it is.
    for (const kept of [
      'difficulty',
      'wanderer_ref',
      'track_marks',
      'origin',
      'origin_file_name',
      'source_trip_title',
    ]) {
      expect(facet).not.toHaveProperty(kept);
    }
    const points = JSON.parse(facet.waypoints) as Array<{ key?: string; linked_place_id?: null }>;
    expect(points[0]?.key).toBe('kept-key');
    expect(typeof points[1]?.key).toBe('string');
    expect(points.map((point) => point.linked_place_id)).toEqual([null, null]);

    const described = keptTourRouteWrite(
      plannedWrite({
        name: 'Described',
        route_geometry: [
          [47, 11, 600],
          [47.01, 11.01, 700],
          [47.02, 11.02, 650],
        ],
        waypoints: [
          { lat: 47, lng: 11, role: 'start', sequence: 0 },
          { lat: 47.02, lng: 11.02, role: 'end', sequence: 1 },
        ],
        description: null,
        website: 'https://example.test/ridge',
      }),
    );
    expect(described.place).toMatchObject({ description: null, website: 'https://example.test/ridge' });
  });
});
