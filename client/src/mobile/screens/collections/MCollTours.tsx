import type { CollectionTourTarget } from '@trek/shared';
import { Check, Route } from 'lucide-react';
import { sourceText } from '../../../components/Tours/collection/keptTourText';
import {
  type CollectionTourTakeOver,
  type PointsChoice,
} from '../../../components/Tours/collection/useCollectionTourTakeOver';
import { useTranslation } from '../../../i18n';
import MSheet from '../../components/MSheet';
import MSkeleton from '../../components/MSkeleton';
import { formOptionClass } from '../trip/sheets/formOptionClass';
import {
  FIELD_CLS,
  FORM_LABEL_CLS,
  FormSheetBody,
  FormSheetFooter,
  FormSheetHeader,
  FormSheetSection,
} from '../trip/sheets/PlSheetChrome';

/** One trip the tour can go into, chosen like a radio row; one the user may not add to stays, dimmed, with the reason. */
function TripRow({ trip, chosen, onChoose }: { trip: CollectionTourTarget; chosen: boolean; onChoose: () => void }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      role="radio"
      aria-checked={chosen}
      disabled={!trip.can_add}
      onClick={onChoose}
      className={`flex min-h-11 w-full items-center gap-2.5 rounded-xl border bg-m-sheetop px-3 py-2 text-start disabled:opacity-50 ${chosen ? 'border-m-act' : 'border-m-rowbr'}`}
    >
      <span className="min-w-0 flex-1">
        <span dir="auto" className="block truncate text-control font-medium text-m-ink">
          {trip.title}
        </span>
        {!trip.can_add && <span className="block text-caption text-m-muted">{t('tours.collection.noPermission')}</span>}
      </span>
      <span
        className={`flex h-5 w-5 flex-none items-center justify-center rounded-full ${chosen ? 'bg-m-act text-m-actfg' : 'border border-[color:var(--m-rowbr)]'}`}
      >
        {chosen && <Check size={12} strokeWidth={3} />}
      </span>
    </button>
  );
}

/** With its points or the line alone; a tour without a line can only bring its points. */
function PointsChips({ takeOver }: { takeOver: CollectionTourTakeOver }) {
  const { t } = useTranslation();
  const tour = takeOver.tour;
  if (!tour) return null;
  const chips: Array<{ value: PointsChoice; label: string; disabled: boolean }> = [
    { value: 'with', label: t('tours.collection.withPoints', { count: tour.waypoint_count }), disabled: false },
    { value: 'without', label: t('tours.collection.lineOnly'), disabled: !tour.has_line },
  ];
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup">
      {chips.map((chip) => (
        <button
          key={chip.value}
          type="button"
          role="radio"
          aria-checked={takeOver.points === chip.value}
          disabled={chip.disabled}
          onClick={() => takeOver.choosePoints(chip.value)}
          className={`${formOptionClass(takeOver.points === chip.value)} disabled:opacity-40`}
        >
          {chip.label}
        </button>
      ))}
    </div>
  );
}

/** The sheet's body while it asks: the trips, the points and the name in the trip. */
function TakeOverForm({ takeOver }: { takeOver: CollectionTourTakeOver }) {
  const { t } = useTranslation();
  if (takeOver.detailStatus === 'loading') return <MSkeleton variant="rows" count={3} className="py-2" />;
  if (takeOver.detailStatus === 'offline' || takeOver.detailStatus === 'error')
    return (
      <div className="rounded-[14px] bg-m-ic p-4 text-control text-m-muted">
        {t(takeOver.detailStatus === 'offline' ? 'tours.collection.offline' : 'tours.library.previewFailed')}
        {takeOver.detailStatus === 'error' && (
          <button type="button" onClick={takeOver.retry} className="ms-2 font-semibold text-m-ink underline">
            {t('tours.planner.retry')}
          </button>
        )}
      </div>
    );
  return (
    <>
      <FormSheetSection title={t('tours.collection.intoTrip')}>
        {takeOver.trips.length === 0 ? (
          <p className="m-0 text-control text-m-muted">{t('tours.collection.noTrips')}</p>
        ) : (
          <div className="space-y-2" role="radiogroup" aria-label={t('tours.collection.intoTrip')}>
            {takeOver.trips.map((trip) => (
              <TripRow
                key={trip.id}
                trip={trip}
                chosen={takeOver.tripId === trip.id}
                onChoose={() => takeOver.chooseTrip(trip.id)}
              />
            ))}
          </div>
        )}
      </FormSheetSection>
      <FormSheetSection title={t('tours.library.controlPoints')}>
        <PointsChips takeOver={takeOver} />
        <label className="mt-3 block space-y-1.5">
          <span className={`block ${FORM_LABEL_CLS}`}>{t('tours.collection.nameInTrip')}</span>
          <input
            value={takeOver.name}
            onChange={(event) => takeOver.setName(event.target.value)}
            className={FIELD_CLS}
          />
        </label>
      </FormSheetSection>
    </>
  );
}

/**
 * Taking a kept tour into a trip on the phone: the same choices as the
 * desktop dialog, from the same hook, as a sheet. It opens from the view of
 * the place the tour is (#2937); removing it is removing that place.
 */
export function MCollTourSheet({ takeOver }: { takeOver: CollectionTourTakeOver }) {
  const { t } = useTranslation();
  const tour = takeOver.tour;
  const title = tour?.name ?? t('tours.collection.add');
  const done = takeOver.done;
  return (
    <MSheet open={takeOver.open} onClose={takeOver.close} ariaLabel={title} form>
      <FormSheetHeader icon={Route} title={title} onClose={takeOver.close} closeLabel={t('common.close')} />
      <FormSheetBody className="space-y-4">
        {tour && <p className="m-0 text-control text-m-muted">{sourceText(tour, t)}</p>}
        {done ? (
          <FormSheetSection>
            <p className="m-0 text-control text-m-ink" role="status">
              {t('tours.collection.taken', { name: done.tourName, trip: done.tripTitle })}
            </p>
          </FormSheetSection>
        ) : (
          <TakeOverForm takeOver={takeOver} />
        )}
      </FormSheetBody>
      <FormSheetFooter
        onCancel={takeOver.close}
        cancelLabel={t(done ? 'common.back' : 'common.cancel')}
        cancelDisabled={takeOver.taking}
        onSubmit={done ? takeOver.openTrip : () => void takeOver.confirm()}
        submitLabel={t(done ? 'tours.collection.openTrip' : 'tours.collection.add')}
        submitDisabled={!done && !takeOver.canConfirm}
      />
    </MSheet>
  );
}
