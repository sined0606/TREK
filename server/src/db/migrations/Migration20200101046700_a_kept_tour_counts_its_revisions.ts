import { engineDdl } from '../migration-utils';
import { Migration } from '@mikro-orm/migrations';

/**
 * P2C-03 for a tour kept in a list: its technical revision, raised by every
 * edit in the list, the same column a trip's tour counts its revisions in. An
 * edit that names the revision it was based on is refused while the kept tour
 * has moved on, so a stale save never overwrites a newer one unseen. Every
 * kept tour there is starts at 1.
 */
export class Migration20200101046700_a_kept_tour_counts_its_revisions extends Migration {
  override name = 'Migration20200101046700_a_kept_tour_counts_its_revisions';

  override up(): void {
    engineDdl(this, {
      sqlite: ['ALTER TABLE collection_tours ADD COLUMN revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1)'],
      postgres: [
        'alter table "collection_tours" add "revision" bigint not null default 1',
        'alter table "collection_tours" add constraint "collection_tours_revision_check" check (revision >= 1)',
      ],
    });
  }
}
