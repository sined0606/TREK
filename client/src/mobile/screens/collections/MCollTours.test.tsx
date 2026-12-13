import type {
  CollectionPlace,
  CollectionTourDetailResponse,
  CollectionTourItem,
  TourCreateResponse,
} from '@trek/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '../../../../tests/helpers/render';
import { useCollectionTourTakeOver } from '../../../components/Tours/collection/useCollectionTourTakeOver';
import { collectionToursRepo } from '../../../repo/collectionToursRepo';
import { useAddonStore } from '../../../store/addonStore';
import { useAuthStore } from '../../../store/authStore';
import { useCollectionStore } from '../../../store/collectionStore';
import { useCollectionTourStore } from '../../../store/collectionTourStore';
import MCollPlaceRow from './MCollPlaceRow';
import { MCollTourSheet } from './MCollTours';

// FE-M-COLLECTION-TOURS-001 and FE-M-COLLECTION-TOURS-003

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('../../../components/shared/Toast', () => ({ useToast: () => toast }));

function kept(over: Partial<CollectionTourItem> = {}): CollectionTourItem {
  return {
    id: 4,
    collection_id: 3,
    name: 'Ridge',
    description: null,
    tour_type: 'hike',
    distance: 8.2,
    elevation_gain: 600,
    elevation_loss: 590,
    duration: 180,
    planned_duration_minutes: null,
    break_additional_minutes: null,
    max_hiking_difficulty: 2,
    wanderer_ref: null,
    origin: 'trek',
    has_line: true,
    waypoint_count: 4,
    source: { tripTitle: 'Alps', tourName: 'Ridge' },
    saved_by: 'mia',
    saved_at: '2026-10-20 10:00:00',
    ...over,
  } as CollectionTourItem;
}

const DETAIL: CollectionTourDetailResponse = {
  tour: kept(),
  line: [
    [47, 11],
    [47.1, 11.1],
  ],
  points: [
    { role: 'start', name: null, shaping: false },
    { role: 'end', name: null, shaping: false },
  ],
  trips: [
    { id: 6, title: 'Coast', start_date: '2026-07-01', end_date: '2026-07-08', can_add: true },
    { id: 7, title: 'Away', start_date: null, end_date: null, can_add: false },
  ],
};

const before = useCollectionStore.getState();

beforeEach(() => {
  useAuthStore.setState({ user: { id: 7 } as never });
  useAddonStore.setState({
    addons: [
      { id: 'tours', enabled: true },
      { id: 'collections', enabled: true },
    ] as never,
  });
  useCollectionTourStore.getState().clear();
  useCollectionStore.setState({ activeId: 3, collections: [{ id: 3, is_owner: true }] as never, members: [] });
  vi.spyOn(collectionToursRepo, 'list').mockResolvedValue({
    tours: [kept(), kept({ id: 5, name: 'Lake loop', tour_type: 'kayak', max_hiking_difficulty: null })],
  });
  vi.spyOn(collectionToursRepo, 'detail').mockResolvedValue(DETAIL);
});
afterEach(() => {
  useCollectionStore.setState(before, true);
  vi.restoreAllMocks();
});

/** The sheet as the place view opens it: from the list's take-over, for one kept tour. */
function SheetFor({ tour }: { tour: CollectionTourItem }) {
  const takeOver = useCollectionTourTakeOver(3);
  return (
    <>
      <button type="button" onClick={() => takeOver.show(tour)}>
        open
      </button>
      <MCollTourSheet takeOver={takeOver} />
    </>
  );
}

const PLACE = {
  id: 4,
  name: 'Ridge',
  status: 'idea',
  address: 'Somewhere',
  category: null,
} as unknown as CollectionPlace;

describe('MCollTours', () => {
  it('FE-M-COLLECTION-TOURS-001: a place that is a kept tour shows its type and measures where its address goes', () => {
    const rowOf = (keptTour: CollectionTourItem | null) => (
      <MCollPlaceRow
        place={PLACE}
        selectMode={false}
        selected={false}
        canEdit
        onOpen={vi.fn()}
        onToggleSelect={vi.fn()}
        onSetStatus={vi.fn()}
        keptTour={keptTour}
        t={(key: string) => key}
      />
    );
    const { rerender } = render(rowOf(kept()));
    const line = screen.getByTestId('kept-tour-line-4');
    expect(within(line).getByTestId('kept-tour-distance')).toHaveTextContent('8.2 km');
    expect(screen.queryByText('Somewhere')).toBeNull();
    rerender(rowOf(null));
    expect(screen.queryByTestId('kept-tour-line-4')).toBeNull();
    expect(screen.getByText('Somewhere')).toBeInTheDocument();
  });

  it('FE-M-COLLECTION-TOURS-003: the sheet dims a trip the user may not add to, and the tour goes in with its points', async () => {
    const takeOver = vi
      .spyOn(collectionToursRepo, 'takeOver')
      .mockResolvedValue({ tour: { name: 'Ridge' } } as TourCreateResponse);
    render(<SheetFor tour={kept()} />);
    fireEvent.click(screen.getByText('open'));
    const coast = await screen.findByRole('radio', { name: /Coast/ });
    expect(screen.getByRole('radio', { name: /Away/ })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Remove from the collection' })).toBeNull();
    fireEvent.click(coast);
    fireEvent.click(screen.getByRole('radio', { name: /4 waypoints/ }));
    fireEvent.click(screen.getByRole('button', { name: /Add to a trip/ }));
    await waitFor(() =>
      expect(takeOver).toHaveBeenCalledWith(6, {
        collection_id: 3,
        collection_tour_id: 4,
        include_waypoints: true,
        name: 'Ridge',
      })
    );
    expect(await screen.findByRole('button', { name: /Open trip/ })).toBeInTheDocument();
  });
});
