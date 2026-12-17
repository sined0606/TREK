import { engineDdl } from '../migration-utils';
import { Migration } from '@mikro-orm/migrations';

/**
 * LIB-03 kept a tour in a list in its own table, beside the list's places, so
 * a list holding only tours read as empty, counted none of them and showed
 * them nowhere a place is shown. A tour in a trip has always been a place
 * with a tour facet: `tours.place_id` is its place's id. A kept tour becomes
 * the same in its list. Each `collection_tours` row gets a
 * `collection_places` row of its own, and is keyed by that place's id from
 * then on (`collection_place_id`, as `tours.place_id`).
 *
 * The place takes what a place holds:
 * - the name, description, website, line, saver and time it was kept;
 * - the list owner as its owner, as every saved place has;
 * - status `idea`, and a position after the list's other places;
 * - its start as its position: the first point of the line, else the
 *   first control point, as a copied tour's place gets it (`copyStart`).
 *
 * The facet keeps the type, every measure and setting, the control points
 * and, when it came from a trip, which one. A saved place that names a kept
 * tour (`place_activity_links.collection_tour_id`) names it by the new key.
 *
 * The mapping runs through two columns this migration adds and drops again:
 * `collection_places.kept_tour_id` names the tour a new place was made for,
 * `place_activity_links.collection_tour_place_id` holds a link's new key
 * until the old one goes. Filling them is the same statement on both
 * engines. SQLite then rebuilds both tables (a key cannot change in place,
 * and a `DROP TABLE` with `foreign_keys = ON` would empty the links through
 * their cascade, so the links are rebuilt too, children dropped first),
 * while Postgres drops and renames columns in place.
 */
export class Migration20200101046690_a_kept_tour_is_a_place_of_its_list extends Migration {
  override name = 'Migration20200101046690_a_kept_tour_is_a_place_of_its_list';

  override async up(): Promise<void> {
    const tours = (await this.execute(
      'SELECT id, route_geometry, waypoints FROM collection_tours ORDER BY created_at, id',
    )) as KeptTourRow[];

    engineDdl(this, {
      sqlite: [
        'ALTER TABLE collection_places ADD COLUMN route_geometry TEXT',
        'ALTER TABLE collection_places ADD COLUMN kept_tour_id INTEGER',
        'ALTER TABLE collection_tours ADD COLUMN collection_place_id INTEGER',
        'ALTER TABLE place_activity_links ADD COLUMN collection_tour_place_id INTEGER',
      ],
      postgres: [
        'alter table "collection_places" add "route_geometry" text null',
        'alter table "collection_places" add "kept_tour_id" bigint null',
        'alter table "collection_tours" add "collection_place_id" bigint null',
        'alter table "place_activity_links" add "collection_tour_place_id" bigint null',
      ],
    });

    // Queued in order, one place per tour; every value comes from the
    // database and is checked to be a whole id or a finite coordinate.
    for (const tour of tours) {
      const id = Number(tour.id);
      if (!Number.isInteger(id)) continue;
      const start = keptTourStart(tour);
      this.addSql(
        `INSERT INTO collection_places (
           collection_id, owner_id, saved_by, name, description, website, route_geometry, lat, lng,
           status, sort_order, created_at, updated_at, kept_tour_id
         )
         SELECT ct.collection_id, c.owner_id, ct.saved_by, ct.name, ct.description, ct.website, ct.route_geometry,
           ${start ? start[0] : 'NULL'}, ${start ? start[1] : 'NULL'}, 'idea',
           (SELECT COALESCE(MAX(cp.sort_order), -1) + 1 FROM collection_places cp WHERE cp.collection_id = ct.collection_id),
           ct.created_at, ct.created_at, ct.id
         FROM collection_tours ct JOIN collections c ON c.id = ct.collection_id
         WHERE ct.id = ${id}`,
      );
    }
    this.addSql(
      `UPDATE collection_tours SET collection_place_id =
         (SELECT cp.id FROM collection_places cp WHERE cp.kept_tour_id = collection_tours.id)`,
    );
    this.addSql(
      `UPDATE place_activity_links SET collection_tour_place_id =
         (SELECT cp.id FROM collection_places cp WHERE cp.kept_tour_id = place_activity_links.collection_tour_id)
       WHERE collection_tour_id IS NOT NULL`,
    );

    engineDdl(this, {
      sqlite: [
        `CREATE TABLE collection_tours_new (
          collection_place_id INTEGER PRIMARY KEY REFERENCES collection_places(id) ON DELETE CASCADE,
          waypoints TEXT NOT NULL,
          tour_type TEXT NOT NULL REFERENCES tour_types(key),
          distance REAL,
          elevation_gain REAL,
          elevation_loss REAL,
          duration REAL,
          planned_duration_minutes INTEGER,
          break_additional_minutes INTEGER,
          difficulty TEXT,
          wanderer_ref TEXT,
          match_confidence REAL,
          max_hiking_difficulty INTEGER,
          bike_profile TEXT,
          run_profile TEXT,
          run_pace_seconds_per_km INTEGER,
          ski_discipline TEXT,
          ski_technique TEXT,
          boat_type TEXT,
          water_context TEXT,
          paddle_speed_kmh REAL,
          portage_speed_kmh REAL,
          paddle_lake_style TEXT,
          track_marks TEXT,
          hiking_preferences TEXT,
          origin TEXT NOT NULL,
          origin_file_name TEXT,
          track_started_at DATETIME,
          track_ended_at DATETIME,
          source_trip_title TEXT,
          source_tour_name TEXT,
          ski_options TEXT
        )`,
        `INSERT INTO collection_tours_new (${FACET_COLUMNS})
          SELECT ${FACET_COLUMNS} FROM collection_tours WHERE collection_place_id IS NOT NULL`,
        `CREATE TABLE place_activity_links_new (
          id INTEGER PRIMARY KEY,
          place_id INTEGER REFERENCES places(id) ON DELETE CASCADE,
          reservation_id INTEGER REFERENCES reservations(id) ON DELETE CASCADE,
          tour_place_id INTEGER REFERENCES tours(place_id) ON DELETE CASCADE,
          collection_place_id INTEGER REFERENCES collection_places(id) ON DELETE CASCADE,
          collection_tour_id INTEGER REFERENCES collection_tours_new(collection_place_id) ON DELETE CASCADE
            CHECK ((place_id IS NOT NULL AND collection_place_id IS NULL AND collection_tour_id IS NULL AND (reservation_id IS NULL) <> (tour_place_id IS NULL)) OR (place_id IS NULL AND reservation_id IS NULL AND tour_place_id IS NULL AND collection_place_id IS NOT NULL AND collection_tour_id IS NOT NULL)),
          linked_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          UNIQUE (place_id, reservation_id),
          UNIQUE (place_id, tour_place_id),
          UNIQUE (collection_place_id, collection_tour_id)
        )`,
        `INSERT INTO place_activity_links_new (
            id, place_id, reservation_id, tour_place_id, collection_place_id, collection_tour_id, linked_by, created_at
          )
          SELECT id, place_id, reservation_id, tour_place_id, collection_place_id, collection_tour_place_id, linked_by, created_at
          FROM place_activity_links WHERE collection_tour_id IS NULL OR collection_tour_place_id IS NOT NULL`,
        'DROP TABLE place_activity_links',
        'DROP TABLE collection_tours',
        'ALTER TABLE collection_tours_new RENAME TO collection_tours',
        'ALTER TABLE place_activity_links_new RENAME TO place_activity_links',
        'CREATE INDEX idx_collection_tours_tour_type ON collection_tours(tour_type)',
        'CREATE INDEX idx_place_activity_links_reservation_id ON place_activity_links(reservation_id)',
        'CREATE INDEX idx_place_activity_links_tour_place_id ON place_activity_links(tour_place_id)',
        'CREATE INDEX idx_place_activity_links_collection_tour_id ON place_activity_links(collection_tour_id)',
        'CREATE INDEX idx_place_activity_links_linked_by ON place_activity_links(linked_by)',
        'ALTER TABLE collection_places DROP COLUMN kept_tour_id',
      ],
      postgres: [
        'alter table "place_activity_links" drop column "collection_tour_id"',
        'alter table "place_activity_links" rename column "collection_tour_place_id" to "collection_tour_id"',
        'alter table "collection_tours" drop column "id"',
        'alter table "collection_tours" drop column "collection_id"',
        'alter table "collection_tours" drop column "saved_by"',
        'alter table "collection_tours" drop column "name"',
        'alter table "collection_tours" drop column "description"',
        'alter table "collection_tours" drop column "website"',
        'alter table "collection_tours" drop column "route_geometry"',
        'alter table "collection_tours" drop column "created_at"',
        'alter table "collection_tours" alter column "source_trip_title" drop not null',
        'alter table "collection_tours" alter column "source_tour_name" drop not null',
        'alter table "collection_tours" add constraint "collection_tours_pkey" primary key ("collection_place_id")',
        'alter table "collection_tours" add constraint "collection_tours_collection_place_id_foreign" foreign key ("collection_place_id") references "collection_places" ("id") on update cascade on delete cascade',
        'create index "idx_place_activity_links_collection_tour_id" on "place_activity_links" ("collection_tour_id")',
        'alter table "place_activity_links" add constraint "place_activity_links_collection_place_id_collecti_252bd_unique" unique ("collection_place_id", "collection_tour_id")',
        'alter table "place_activity_links" add constraint "place_activity_links_collection_tour_id_check" check ((place_id IS NOT NULL AND collection_place_id IS NULL AND collection_tour_id IS NULL AND (reservation_id IS NULL) <> (tour_place_id IS NULL)) OR (place_id IS NULL AND reservation_id IS NULL AND tour_place_id IS NULL AND collection_place_id IS NOT NULL AND collection_tour_id IS NOT NULL))',
        'alter table "place_activity_links" add constraint "place_activity_links_collection_tour_id_foreign" foreign key ("collection_tour_id") references "collection_tours" ("collection_place_id") on delete cascade',
        'alter table "collection_places" drop column "kept_tour_id"',
      ],
    });
  }
}

interface KeptTourRow {
  id: number | string;
  route_geometry: string | null;
  waypoints: string | null;
}

/** The facet columns a kept tour keeps, in the order both tables hold them. */
const FACET_COLUMNS = [
  'collection_place_id',
  'waypoints',
  'tour_type',
  'distance',
  'elevation_gain',
  'elevation_loss',
  'duration',
  'planned_duration_minutes',
  'break_additional_minutes',
  'difficulty',
  'wanderer_ref',
  'match_confidence',
  'max_hiking_difficulty',
  'bike_profile',
  'run_profile',
  'run_pace_seconds_per_km',
  'ski_discipline',
  'ski_technique',
  'boat_type',
  'water_context',
  'paddle_speed_kmh',
  'portage_speed_kmh',
  'paddle_lake_style',
  'track_marks',
  'hiking_preferences',
  'origin',
  'origin_file_name',
  'track_started_at',
  'track_ended_at',
  'source_trip_title',
  'source_tour_name',
  'ski_options',
].join(', ');

/**
 * Where a kept tour starts: the first point of its line, else its first
 * control point, as `copyStart` reads a copied tour. A migration keeps its own
 * copy, so it reads the rows as they were when it shipped.
 */
function keptTourStart(tour: KeptTourRow): [number, number] | null {
  const first = tour.route_geometry ? firstEntry(tour.route_geometry) : firstEntry(tour.waypoints);
  if (first == null) return null;
  const [lat, lng] = Array.isArray(first)
    ? [first[0], first[1]]
    : [(first as { lat?: unknown }).lat, (first as { lng?: unknown }).lng];
  return isCoordinate(lat, 90) && isCoordinate(lng, 180) ? [lat, lng] : null;
}

function firstEntry(text: string | null): unknown {
  if (!text) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return Array.isArray(parsed) && parsed.length > 0 && parsed[0] !== null && typeof parsed[0] === 'object'
      ? parsed[0]
      : null;
  } catch {
    return null;
  }
}

function isCoordinate(value: unknown, limit: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit;
}
