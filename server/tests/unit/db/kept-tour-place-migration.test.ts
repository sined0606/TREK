/**
 * `Migration20200101046690_a_kept_tour_is_a_place_of_its_list`: every tour kept
 * in a list becomes a place of that list, with the tour facet keyed by the
 * place's id, as a tour in a trip is. The place starts where the tour does,
 * stands after the list's places and keeps the name, line and saver; a saved
 * place that named the tour names it by the new key; deleting the place takes
 * the tour and the link along.
 */
import { createMigrationOrm, migrateTo, pendingNames, rawExec, rawQuery } from '../../helpers/migration-step';
import type { MikroORM } from '@mikro-orm/sqlite';

import { describe, expect, it } from 'vitest';

const TARGET = 'Migration20200101046690_a_kept_tour_is_a_place_of_its_list';

async function ormBeforeTarget(): Promise<MikroORM> {
  const orm = await createMigrationOrm();
  const names = await pendingNames(orm);
  const index = names.indexOf(TARGET);
  expect(index).toBeGreaterThan(0);
  await migrateTo(orm, names[index - 1]);
  return orm;
}

const LINE = JSON.stringify([
  [47.1, 11.2, 900],
  [47.2, 11.3, 1200],
]);
const POINTS = JSON.stringify([{ lat: 46.5, lng: 10.5, kind: 'stop' }]);

async function keptTour(
  orm: MikroORM,
  id: number,
  name: string,
  routeGeometry: string | null,
  waypoints: string,
  createdAt: string,
): Promise<void> {
  await rawExec(
    orm,
    `INSERT INTO collection_tours (id, collection_id, saved_by, name, description, website, route_geometry, waypoints,
       tour_type, distance, origin, source_trip_title, source_tour_name, created_at)
     VALUES (${id}, 5, 2, '${name}', 'Up and back', 'https://example.test', ${routeGeometry ? `'${routeGeometry}'` : 'NULL'},
       '${waypoints}', 'hike', 4200, 'trek', 'Alps', '${name}', '${createdAt}')`,
  );
}

async function seed(orm: MikroORM): Promise<void> {
  await rawExec(orm, "INSERT INTO users (id, username, email, password_hash) VALUES (1, 'owner', 'owner@test', 'x')");
  await rawExec(orm, "INSERT INTO users (id, username, email, password_hash) VALUES (2, 'member', 'member@test', 'x')");
  await rawExec(orm, "INSERT INTO collections (id, owner_id, name) VALUES (5, 1, 'Tirol')");
  await rawExec(
    orm,
    `INSERT INTO collection_places (id, collection_id, owner_id, saved_by, name, lat, lng, sort_order)
     VALUES (30, 5, 1, 1, 'Hut', 47.0, 11.0, 0)`,
  );
  await keptTour(orm, 7, 'Ridge', LINE, POINTS, '2026-11-01 09:00:00');
  await keptTour(orm, 8, 'Lake loop', null, POINTS, '2026-11-02 09:00:00');
  await keptTour(orm, 9, 'Sketch', null, '[]', '2026-11-03 09:00:00');
  await rawExec(
    orm,
    'INSERT INTO place_activity_links (id, collection_place_id, collection_tour_id, linked_by) VALUES (40, 30, 7, 1)',
  );
}

describe('Kept tour as a place migration', () => {
  it('KTPLMIG-001: gives every kept tour a place of its list that starts where the tour does', async () => {
    const orm = await ormBeforeTarget();
    try {
      await seed(orm);
      await migrateTo(orm, TARGET);

      const places = await rawQuery<{ id: number; name: string }>(
        orm,
        `SELECT id, collection_id, owner_id, saved_by, name, description, website, route_geometry, lat, lng, status,
           sort_order, created_at FROM collection_places ORDER BY sort_order`,
      );
      expect(places).toEqual([
        expect.objectContaining({ id: 30, name: 'Hut', sort_order: 0, route_geometry: null }),
        expect.objectContaining({
          collection_id: 5,
          owner_id: 1,
          saved_by: 2,
          name: 'Ridge',
          description: 'Up and back',
          website: 'https://example.test',
          route_geometry: LINE,
          lat: 47.1,
          lng: 11.2,
          status: 'idea',
          sort_order: 1,
          created_at: '2026-11-01 09:00:00',
        }),
        expect.objectContaining({ name: 'Lake loop', route_geometry: null, lat: 46.5, lng: 10.5, sort_order: 2 }),
        expect.objectContaining({ name: 'Sketch', lat: null, lng: null, sort_order: 3 }),
      ]);

      const placeIdOf = new Map(places.map((p) => [p.name, p.id]));
      expect(
        await rawQuery(
          orm,
          'SELECT collection_place_id, tour_type, distance, waypoints, source_tour_name FROM collection_tours ORDER BY collection_place_id',
        ),
      ).toEqual([
        {
          collection_place_id: placeIdOf.get('Ridge'),
          tour_type: 'hike',
          distance: 4200,
          waypoints: POINTS,
          source_tour_name: 'Ridge',
        },
        {
          collection_place_id: placeIdOf.get('Lake loop'),
          tour_type: 'hike',
          distance: 4200,
          waypoints: POINTS,
          source_tour_name: 'Lake loop',
        },
        {
          collection_place_id: placeIdOf.get('Sketch'),
          tour_type: 'hike',
          distance: 4200,
          waypoints: '[]',
          source_tour_name: 'Sketch',
        },
      ]);
      expect(
        await rawQuery(orm, 'SELECT id, collection_place_id, collection_tour_id, linked_by FROM place_activity_links'),
      ).toEqual([{ id: 40, collection_place_id: 30, collection_tour_id: placeIdOf.get('Ridge'), linked_by: 1 }]);
      expect(await rawQuery(orm, 'SELECT * FROM pragma_foreign_key_check')).toEqual([]);
      expect(
        await rawQuery(orm, "SELECT name FROM pragma_table_info('collection_places') WHERE name = 'kept_tour_id'"),
      ).toEqual([]);
    } finally {
      await orm.close(true);
    }
  });

  it('KTPLMIG-002: deleting the place takes the kept tour and its links along', async () => {
    const orm = await ormBeforeTarget();
    try {
      await seed(orm);
      await migrateTo(orm, TARGET);
      const [ridge] = await rawQuery<{ id: number }>(orm, "SELECT id FROM collection_places WHERE name = 'Ridge'");

      await rawExec(orm, `DELETE FROM collection_places WHERE id = ${Number(ridge.id)}`);

      expect(await rawQuery(orm, 'SELECT collection_place_id FROM collection_tours')).toHaveLength(2);
      expect(await rawQuery(orm, 'SELECT id FROM place_activity_links')).toEqual([]);
    } finally {
      await orm.close(true);
    }
  });
});
