import { act, renderHook, waitFor } from '@testing-library/react';
import type { CollectionTourItem, CollectionTourMapLine } from '@trek/shared';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TranslationProvider } from '../../../i18n/TranslationContext';
import { collectionToursRepo } from '../../../repo/collectionToursRepo';
import { OnlineOnlyError } from '../../../repo/onlineOnly';
import { useCollectionTourStore } from '../../../store/collectionTourStore';
import { tourMapFramePoints, tourMapLayer } from './collectionTourMap';
import { useCollectionTourMap } from './useCollectionTourMap';

// FE-COLLECTION-TOUR-MAP-001 to FE-COLLECTION-TOUR-MAP-007 (#2937)

vi.mock('../../shared/Toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));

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
    waypoint_count: 2,
    source: { tripTitle: 'Alps', tourName: 'Ridge' },
    saved_by: 'mia',
    saved_at: '2026-10-20 10:00:00',
    ...over,
  } as CollectionTourItem;
}

const RIDGE: CollectionTourMapLine = {
  id: 4,
  name: 'Ridge',
  tour_type: 'hike',
  line: [
    [47, 11],
    [47.1, 11.1],
  ],
};

function wrapper({ children }: { children: ReactNode }) {
  return (
    <MemoryRouter>
      <TranslationProvider>{children}</TranslationProvider>
    </MemoryRouter>
  );
}

/** The store as the list leaves it once collection 3's tours are read, and what a read answers from then on. */
function listRead(tours: CollectionTourItem[]) {
  vi.spyOn(collectionToursRepo, 'list').mockResolvedValue({ tours });
  useCollectionTourStore.setState({ collectionIds: [3], tours, status: 'ready' });
}

beforeEach(() => {
  useCollectionTourStore.getState().clear();
});
afterEach(() => vi.restoreAllMocks());

describe('collectionTourMap', () => {
  it('FE-COLLECTION-TOUR-MAP-001: draws each line, by the place its tour is, and frames the whole of it', () => {
    const layer = tourMapLayer([RIDGE, { ...RIDGE, id: 5, line: [] }]);
    expect(layer.routes).toEqual([RIDGE.line]);
    expect(layer.ids).toEqual([4]);
    expect(tourMapFramePoints(layer)).toEqual(RIDGE.line);
    expect(tourMapFramePoints(null)).toEqual([]);
  });
});

describe('useCollectionTourMap', () => {
  it('FE-COLLECTION-TOUR-MAP-002: a place of the list that is a kept tour answers with its tour, any other with none', async () => {
    vi.spyOn(collectionToursRepo, 'mapLines').mockResolvedValue({ tours: [] });
    listRead([kept()]);
    const { result } = renderHook(() => useCollectionTourMap([3]), { wrapper });
    await waitFor(() => expect(result.current.keptTourOf(4)?.name).toBe('Ridge'));
    expect(result.current.keptTourOf(5)).toBeNull();
    expect(result.current.keptTourOf(null)).toBeNull();
  });

  it('FE-COLLECTION-TOUR-MAP-003: reads the lines once the list is there, and the place view opens the take-over', async () => {
    const mapLines = vi.spyOn(collectionToursRepo, 'mapLines').mockResolvedValue({ tours: [RIDGE] });
    vi.spyOn(collectionToursRepo, 'detail').mockReturnValue(new Promise(() => undefined));
    listRead([kept()]);
    const { result } = renderHook(() => useCollectionTourMap([3]), { wrapper });
    await waitFor(() => expect(result.current.layer).not.toBeNull());
    expect(mapLines).toHaveBeenCalledWith(3, expect.any(AbortSignal));
    expect(result.current.layer).toEqual({ routes: [RIDGE.line], ids: [4] });

    act(() => result.current.takeOver.show(kept()));
    expect(result.current.takeOver.open).toBe(true);
    expect(result.current.takeOver.tour?.id).toBe(4);
  });

  it('FE-COLLECTION-TOUR-MAP-004: reads again when a tour joins the list, never for one without a line', async () => {
    const mapLines = vi.spyOn(collectionToursRepo, 'mapLines').mockResolvedValue({ tours: [RIDGE] });
    listRead([kept({ id: 9, has_line: false })]);
    const { result } = renderHook(() => useCollectionTourMap([3]), { wrapper });
    // The read the hook makes as the list opens settles first.
    await act(async () => undefined);
    expect(mapLines).not.toHaveBeenCalled();
    act(() => listRead([kept({ id: 9, has_line: false }), kept()]));
    await waitFor(() => expect(result.current.layer).not.toBeNull());
    expect(mapLines).toHaveBeenCalledTimes(1);
    act(() => listRead([kept()]));
    expect(mapLines).toHaveBeenCalledTimes(1);
  });

  it('FE-COLLECTION-TOUR-MAP-005: asks for the list itself when the map opens first, and nothing with no list open', async () => {
    const list = vi.spyOn(collectionToursRepo, 'list').mockResolvedValue({ tours: [kept()] });
    vi.spyOn(collectionToursRepo, 'mapLines').mockResolvedValue({ tours: [RIDGE] });
    const { result: none } = renderHook(() => useCollectionTourMap([]), { wrapper });
    expect(none.current.layer).toBeNull();
    expect(list).not.toHaveBeenCalled();

    const { result } = renderHook(() => useCollectionTourMap([3]), { wrapper });
    await waitFor(() => expect(result.current.layer).not.toBeNull());
    expect(list).toHaveBeenCalledWith(3);
  });

  it('FE-COLLECTION-TOUR-MAP-007: on "All saved" reads the tours and lines of every list it shows one of', async () => {
    const lake = kept({ id: 8, collection_id: 6, name: 'Lake' });
    const list = vi
      .spyOn(collectionToursRepo, 'list')
      .mockImplementation(async (id: number) => ({ tours: id === 6 ? [lake] : [kept()] }));
    const mapLines = vi
      .spyOn(collectionToursRepo, 'mapLines')
      .mockImplementation(async (id: number) => ({ tours: id === 6 ? [{ ...RIDGE, id: 8 }] : [RIDGE] }));
    const { result } = renderHook(() => useCollectionTourMap([6, 3]), { wrapper });
    await waitFor(() => expect(result.current.layer?.ids).toEqual([4, 8]));
    expect(list.mock.calls.map(([id]) => id)).toEqual([3, 6]);
    expect(mapLines.mock.calls.map(([id]) => id)).toEqual([3, 6]);
    expect(result.current.keptTourOf(8)?.name).toBe('Lake');
    expect(result.current.keptTourOf(4)?.name).toBe('Ridge');
  });

  it('FE-COLLECTION-TOUR-MAP-006: offline or refused, the map keeps its places alone', async () => {
    vi.spyOn(collectionToursRepo, 'mapLines').mockRejectedValue(new OnlineOnlyError());
    listRead([kept()]);
    const { result } = renderHook(() => useCollectionTourMap([3]), { wrapper });
    await waitFor(() => expect(collectionToursRepo.mapLines).toHaveBeenCalled());
    await act(async () => undefined);
    expect(result.current.layer).toBeNull();
  });
});
