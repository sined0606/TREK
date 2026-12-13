import { act, renderHook, waitFor } from '@testing-library/react';
import type { CollectionTourItem, CollectionTourMapLine } from '@trek/shared';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TranslationProvider } from '../../../i18n/TranslationContext';
import { collectionToursRepo } from '../../../repo/collectionToursRepo';
import { OnlineOnlyError } from '../../../repo/onlineOnly';
import { useCollectionTourStore } from '../../../store/collectionTourStore';
import { tourIdOfStartPin, tourMapFramePoints, tourMapShapes, tourStartPinId } from './collectionTourMap';
import { useCollectionTourMap } from './useCollectionTourMap';

// FE-COLLECTION-TOUR-MAP-001 to FE-COLLECTION-TOUR-MAP-006 (#2937)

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

/** The store as the list leaves it once collection 3's tours are read. */
function listRead(tours: CollectionTourItem[]) {
  useCollectionTourStore.setState({ collectionId: 3, tours, status: 'ready' });
}

beforeEach(() => {
  useCollectionTourStore.getState().clear();
});
afterEach(() => vi.restoreAllMocks());

describe('collectionTourMap', () => {
  it('FE-COLLECTION-TOUR-MAP-001: draws each line and pins its first point, named by the tour and its type', () => {
    const shapes = tourMapShapes([RIDGE, { ...RIDGE, id: 5, line: [] }], (type) => `type:${type}`);
    expect(shapes.routes).toEqual([RIDGE.line]);
    expect(shapes.starts).toEqual([{ id: 'tour:4', lat: 47, lng: 11, name: 'Ridge', detail: 'type:hike', label: '▶' }]);
    expect(tourMapFramePoints(shapes)).toEqual(RIDGE.line);
    expect(tourMapFramePoints(null)).toEqual([]);
  });

  it('FE-COLLECTION-TOUR-MAP-002: a start pin names its tour, and nothing else does', () => {
    expect(tourIdOfStartPin(tourStartPinId(12))).toBe(12);
    expect(tourIdOfStartPin('3')).toBeNull();
    expect(tourIdOfStartPin('tour:abc')).toBeNull();
    expect(tourIdOfStartPin('tour:0')).toBeNull();
  });
});

describe('useCollectionTourMap', () => {
  it('FE-COLLECTION-TOUR-MAP-003: reads the lines once the list is there, and the pin opens the tour', async () => {
    const mapLines = vi.spyOn(collectionToursRepo, 'mapLines').mockResolvedValue({ tours: [RIDGE] });
    vi.spyOn(collectionToursRepo, 'detail').mockReturnValue(new Promise(() => undefined));
    listRead([kept()]);
    const { result } = renderHook(() => useCollectionTourMap(3), { wrapper });
    await waitFor(() => expect(result.current.layer).not.toBeNull());
    expect(mapLines).toHaveBeenCalledWith(3, expect.any(AbortSignal));
    expect(result.current.layer?.routes).toEqual([RIDGE.line]);
    expect(result.current.layer?.starts[0]).toMatchObject({ id: 'tour:4', name: 'Ridge', detail: 'Hike' });

    act(() => result.current.layer?.onOpenStart('tour:4'));
    expect(result.current.takeOver.open).toBe(true);
    expect(result.current.takeOver.tour?.id).toBe(4);
  });

  it('FE-COLLECTION-TOUR-MAP-004: reads again when a tour joins the list, never for one without a line', async () => {
    const mapLines = vi.spyOn(collectionToursRepo, 'mapLines').mockResolvedValue({ tours: [RIDGE] });
    listRead([kept({ id: 9, has_line: false })]);
    const { result } = renderHook(() => useCollectionTourMap(3), { wrapper });
    expect(mapLines).not.toHaveBeenCalled();
    act(() => listRead([kept({ id: 9, has_line: false }), kept()]));
    await waitFor(() => expect(result.current.layer).not.toBeNull());
    expect(mapLines).toHaveBeenCalledTimes(1);
    act(() => listRead([kept()]));
    expect(mapLines).toHaveBeenCalledTimes(1);
  });

  it('FE-COLLECTION-TOUR-MAP-005: asks for the list itself when the map opens first, and nothing on "All saved"', async () => {
    const list = vi.spyOn(collectionToursRepo, 'list').mockResolvedValue({ tours: [kept()] });
    vi.spyOn(collectionToursRepo, 'mapLines').mockResolvedValue({ tours: [RIDGE] });
    const { result: none } = renderHook(() => useCollectionTourMap(null), { wrapper });
    expect(none.current.layer).toBeNull();
    expect(list).not.toHaveBeenCalled();

    const { result } = renderHook(() => useCollectionTourMap(3), { wrapper });
    await waitFor(() => expect(result.current.layer).not.toBeNull());
    expect(list).toHaveBeenCalledWith(3);
  });

  it('FE-COLLECTION-TOUR-MAP-006: offline or refused, the map keeps its places alone', async () => {
    vi.spyOn(collectionToursRepo, 'mapLines').mockRejectedValue(new OnlineOnlyError());
    listRead([kept()]);
    const { result } = renderHook(() => useCollectionTourMap(3), { wrapper });
    await waitFor(() => expect(collectionToursRepo.mapLines).toHaveBeenCalled());
    await act(async () => undefined);
    expect(result.current.layer).toBeNull();
  });
});
