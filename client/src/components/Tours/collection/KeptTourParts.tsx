import type { CollectionTourItem } from '@trek/shared';
import { CopyPlus, Gauge, Moon, Mountain, PenLine, Waypoints } from 'lucide-react';
import { createElement } from 'react';
import { useTranslation } from '../../../i18n';
import { useSettingsStore } from '../../../store/settingsStore';
import { WhiteBadge } from '../../Planner/planParts';
import { Tooltip } from '../../shared/Tooltip';
import { TourMeasurePills } from '../library/tourPreviewParts';
import { runPaceText } from '../run/runPaceText';
import { tourDayRowIcon } from '../tourDayRowIcon';
import { KeptTourPreview } from './CollectionTourTakeOverDialog';
import { sourceText } from './keptTourText';
import { useKeptTourDetail } from './useCollectionTourTakeOver';

const BADGE_ICON = 'flex-none text-content-faint';

/**
 * #2937: a kept tour's grade (T1 to T6) as a badge beside its measures, its
 * tooltip naming the grade; the row's tile shows the place's picture.
 */
function KeptTourGrade({ level }: { level: number | null | undefined }) {
  const { t } = useTranslation();
  if (level == null) return null;
  const label = t(`tours.planner.difficulty.t${level}`);
  return (
    <Tooltip label={label}>
      <span className="inline-flex" data-testid="kept-tour-grade" aria-label={label}>
        <WhiteBadge icon={<Mountain size={10} strokeWidth={2.2} className={BADGE_ICON} />}>{`T${level}`}</WhiteBadge>
      </span>
    </Tooltip>
  );
}

/**
 * What a trip's list shows of a tour beyond its measures: a run's pace, a
 * multi-day tour's stages and how many points it keeps, each a badge whose
 * tooltip names it.
 */
function KeptTourBadges({ tour }: { tour: CollectionTourItem }) {
  const { t } = useTranslation();
  const unit = useSettingsStore((state) => state.settings.distance_unit) ?? 'metric';
  const pace = runPaceText(tour, t, unit);
  const stages = tour.stage_count ? t('tours.stages.count', { count: tour.stage_count }) : null;
  const points = t('tours.collection.points', { count: tour.waypoint_count });
  return (
    <>
      {pace && (
        <Tooltip label={t('tours.run.pace')}>
          <span className="inline-flex" data-testid="kept-tour-pace" aria-label={`${t('tours.run.pace')}: ${pace}`}>
            <WhiteBadge icon={<Gauge size={10} strokeWidth={2.2} className={BADGE_ICON} />}>{pace}</WhiteBadge>
          </span>
        </Tooltip>
      )}
      {stages && (
        <span className="inline-flex" data-testid="kept-tour-stages">
          <WhiteBadge icon={<Moon size={10} strokeWidth={2.2} className={BADGE_ICON} />}>{stages}</WhiteBadge>
        </span>
      )}
      {tour.waypoint_count > 0 && (
        <Tooltip label={points}>
          <span className="inline-flex" aria-label={points} data-testid="kept-tour-points">
            <WhiteBadge icon={<Waypoints size={10} strokeWidth={2.2} className={BADGE_ICON} />}>
              {tour.waypoint_count}
            </WhiteBadge>
          </span>
        </Tooltip>
      )}
    </>
  );
}

/**
 * #2937: the second line of a list row whose place is a kept tour, as a day
 * row of a trip shows its tour: the type, the grade, then the measures and badges, where
 * a place shows its address. Desktop and phone rows both show it.
 */
export function KeptTourSubline({ tour, className }: { tour: CollectionTourItem; className?: string }) {
  const { t } = useTranslation();
  return (
    <span className={className} data-testid={`kept-tour-line-${tour.id}`}>
      <Tooltip label={sourceText(tour, t)}>
        <span className="inline-flex items-center gap-1">
          {createElement(tourDayRowIcon(tour.tour_type), { size: 11, className: 'flex-none' })}
          <span>{t(`tourTypes.${tour.tour_type}`)}</span>
        </span>
      </Tooltip>
      <KeptTourGrade level={tour.max_hiking_difficulty} />
      <TourMeasurePills tour={tour} testPrefix="kept-tour" />
      <KeptTourBadges tour={tour} />
    </span>
  );
}

/**
 * #2937: what the view of a saved place shows when the place is a kept tour:
 * the tour on a small map with its facts and points, where it was kept from,
 * and the way into a trip with the choices that asks for. Desktop and phone
 * views both show it.
 */
export function KeptTourCard({
  tour,
  onTake,
  onEdit,
}: {
  tour: CollectionTourItem;
  onTake: (tour: CollectionTourItem) => void;
  /** Opens the tour in the planner; only the desktop passes it, and only for a list the user may change. */
  onEdit?: (tour: CollectionTourItem) => void;
}) {
  const { t } = useTranslation();
  const detail = useKeptTourDetail(tour, 0);
  return (
    <section aria-label={t('tours.title')} className="flex min-w-0 flex-col gap-3" data-testid="kept-tour-card">
      <KeptTourPreview tour={tour} detail={detail.data} status={detail.status} />
      <button
        type="button"
        onClick={() => onTake(tour)}
        className="inline-flex items-center justify-center gap-2 rounded-lg border border-edge bg-surface-card px-3 py-2 text-control font-semibold text-content hover:bg-surface-hover"
      >
        <CopyPlus size={14} strokeWidth={2} />
        {t('tours.collection.add')}
      </button>
      {onEdit && tour.waypoint_count >= 2 && (
        <button
          type="button"
          onClick={() => onEdit(tour)}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-edge bg-surface-card px-3 py-2 text-control font-semibold text-content hover:bg-surface-hover"
        >
          <PenLine size={14} strokeWidth={2} />
          {t('tours.planner.editTitle')}
        </button>
      )}
    </section>
  );
}
