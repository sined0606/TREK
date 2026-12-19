import { act, renderHook, waitFor } from '@testing-library/react';
import type { Collection, CollectionMember } from '@trek/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OnlineOnlyError } from '../../repo/onlineOnly';
import { useAddonStore } from '../../store/addonStore';
import { useAuthStore } from '../../store/authStore';
import { useCollectionStore } from '../../store/collectionStore';
import { collectionTourEditorPath, editorFocusPoints } from './collectionTourEditorModel';
import { useCollectionTourEditor } from './useCollectionTourEditor';

// FE-PAGE-COLTOUREDITOR-HOOK-001 to FE-PAGE-COLTOUREDITOR-HOOK-008

const h = vi.hoisted(() => ({
  params: { id: '3' } as { id?: string; tourId?: string },
  navigate: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
  planner: {
    mode: { type: 'neutral' } as { type: string },
    waypoints: [] as { lat: number; lng: number }[],
    mapFocusKey: 0,
    startNewTour: vi.fn(),
    openTour: vi.fn(),
  },
  plannerOptions: null as null | Record<string, unknown>,
  repo: { plan: vi.fn(), update: vi.fn(), planDetail: vi.fn() },
  paddleSync: vi.fn(),
}));

vi.mock('react-router', () => ({ useParams: () => h.params, useNavigate: () => h.navigate }));
vi.mock('../../components/shared/Toast', () => ({ useToast: () => h.toast }));
vi.mock('../../components/Tours/planner/useTourPlanner', () => ({
  useTourPlanner: (options: Record<string, unknown>) => {
    h.plannerOptions = options;
    return h.planner;
  },
}));
vi.mock('../../repo/collectionToursRepo', () => ({ collectionToursRepo: h.repo }));
vi.mock('../../components/Tours/paddle/usePaddleObstacleSync', () => ({ usePaddleObstacleSync: h.paddleSync }));
vi.mock('../tripPlanner/useTourMapLines', () => ({
  useTourMapLines: () => ({
    drawn: { route: null, walking: null, colors: null, overlays: [] },
    offered: { ways: null, focus: null, frame: null },
  }),
}));
vi.mock('../../hooks/useTileUrl', () => ({ useTileUrl: () => 'tiles' }));

const list = { id: 3, name: 'Alps', is_owner: true } as Collection;

function seed({
  owner = true,
  role = 'viewer',
  tours = true,
}: { owner?: boolean; role?: string; tours?: boolean } = {}) {
  const members = owner ? [] : ([{ user_id: 1, is_owner: false, role }] as CollectionMember[]);
  useCollectionStore.setState({ collections: [{ ...list, is_owner: owner }], activeId: 3, members, places: [] });
  useAddonStore.setState({ loaded: true, failed: false, addons: [{ id: 'tours', enabled: tours }] as never[] });
  useAuthStore.setState({ user: { id: 1 } as never });
}

function plannerOption<T>(key: string): T {
  return h.plannerOptions?.[key] as T;
}

beforeEach(() => {
  vi.clearAllMocks();
  h.params = { id: '3' };
  h.planner.mode = { type: 'neutral' };
  h.planner.waypoints = [];
  h.planner.openTour.mockResolvedValue(true);
  seed();
});

describe('useCollectionTourEditor', () => {
  it('FE-PAGE-COLTOUREDITOR-HOOK-001: starts a new tour once, in a planner without a trip that may edit but not assign', async () => {
    const { rerender } = renderHook(() => useCollectionTourEditor());
    await waitFor(() => expect(h.planner.startNewTour).toHaveBeenCalledTimes(1));
    rerender();
    expect(h.planner.startNewTour).toHaveBeenCalledTimes(1);
    expect(h.plannerOptions).toMatchObject({ tripId: null, canEdit: true, canAssign: false });
    expect(h.paddleSync).toHaveBeenCalledWith(null, true);
    expect(h.navigate).not.toHaveBeenCalled();
  });

  it('FE-PAGE-COLTOUREDITOR-HOOK-002: the planner saves, opens and updates through the list', async () => {
    renderHook(() => useCollectionTourEditor());
    const plannerList = plannerOption<{
      create: (p: unknown) => Promise<unknown>;
      update: (id: number, p: unknown) => Promise<unknown>;
      detail: (id: number, s: AbortSignal) => Promise<unknown>;
    }>('list');
    const signal = new AbortController().signal;
    h.repo.plan.mockResolvedValue('planned');
    h.repo.update.mockResolvedValue('updated');
    h.repo.planDetail.mockResolvedValue('read');
    await expect(plannerList.create({ name: 'A' })).resolves.toBe('planned');
    await expect(plannerList.update(8, { name: 'B' })).resolves.toBe('updated');
    await expect(plannerList.detail(8, signal)).resolves.toBe('read');
    expect(h.repo.plan).toHaveBeenCalledWith(3, { name: 'A' });
    expect(h.repo.update).toHaveBeenCalledWith(3, 8, { name: 'B' });
    expect(h.repo.planDetail).toHaveBeenCalledWith(3, 8, signal);
    // Offline the save fails as it does elsewhere, and the user is told collections need a connection.
    h.repo.plan.mockRejectedValue(new OnlineOnlyError());
    await expect(plannerList.create({ name: 'A' })).rejects.toBeInstanceOf(OnlineOnlyError);
    expect(h.toast.error).toHaveBeenCalledWith('tours.collection.offline');
  });

  it('FE-PAGE-COLTOUREDITOR-HOOK-003: a new tour saved is announced as kept in the list, and the list is back with its places read again', async () => {
    const refreshActive = vi.fn(async () => {});
    useCollectionStore.setState({ refreshActive });
    renderHook(() => useCollectionTourEditor());
    act(() => plannerOption<(r: unknown) => void>('onSaved')({ tour: { place_id: 9, name: 'Ridge' }, waypoints: [] }));
    expect(h.toast.success).toHaveBeenCalledWith('tours.collection.kept');
    expect(refreshActive).toHaveBeenCalledTimes(1);
    expect(h.navigate).toHaveBeenCalledWith('/places/3', { replace: true });
  });

  it('FE-PAGE-COLTOUREDITOR-HOOK-004: an edit opens the kept tour once and is announced as saved', async () => {
    h.params = { id: '3', tourId: '8' };
    const { rerender } = renderHook(() => useCollectionTourEditor());
    await waitFor(() => expect(h.planner.openTour).toHaveBeenCalledWith({ place_id: 8 }));
    rerender();
    expect(h.planner.openTour).toHaveBeenCalledTimes(1);
    expect(h.planner.startNewTour).not.toHaveBeenCalled();
    act(() => plannerOption<(r: unknown) => void>('onSaved')({ tour: { place_id: 8, name: 'Ridge' }, waypoints: [] }));
    expect(h.toast.success).toHaveBeenCalledWith('tours.planner.saved');
    expect(h.navigate).toHaveBeenCalledWith('/places/3', { replace: true });
  });

  it('FE-PAGE-COLTOUREDITOR-HOOK-005: a kept tour that cannot be opened sends the user back with a toast', async () => {
    h.params = { id: '3', tourId: '8' };
    h.planner.openTour.mockResolvedValue(false);
    renderHook(() => useCollectionTourEditor());
    await waitFor(() => expect(h.navigate).toHaveBeenCalledWith('/places/3', { replace: true }));
    expect(h.toast.error).toHaveBeenCalledWith('tours.planner.openFailed');
  });

  it('FE-PAGE-COLTOUREDITOR-HOOK-006: the planner back at nothing open after a tour was open goes back to the list', () => {
    const { rerender } = renderHook(() => useCollectionTourEditor());
    expect(h.navigate).not.toHaveBeenCalled();
    h.planner.mode = { type: 'new-draft' };
    rerender();
    expect(h.navigate).not.toHaveBeenCalled();
    h.planner.mode = { type: 'neutral' };
    rerender();
    expect(h.navigate).toHaveBeenCalledWith('/places/3', { replace: true });
  });

  it.each([
    ['a viewer of the list', { owner: false, role: 'viewer' }],
    ['Tours switched off', { tours: false }],
  ])('FE-PAGE-COLTOUREDITOR-HOOK-007: %s is sent back to the list and nothing starts', async (_name, setup) => {
    seed(setup);
    renderHook(() => useCollectionTourEditor());
    await waitFor(() => expect(h.navigate).toHaveBeenCalledWith('/places/3', { replace: true }));
    expect(h.planner.startNewTour).not.toHaveBeenCalled();
  });

  it('FE-PAGE-COLTOUREDITOR-HOOK-008: an editor of a shared list plans; a list the store does not hold is read first', async () => {
    seed({ owner: false, role: 'editor' });
    useCollectionStore.setState({ activeId: null });
    const setActive = vi.fn(async () => useCollectionStore.setState({ activeId: 3 }));
    useCollectionStore.setState({ setActive });
    renderHook(() => useCollectionTourEditor());
    await waitFor(() => expect(h.planner.startNewTour).toHaveBeenCalledTimes(1));
    expect(setActive).toHaveBeenCalledWith(3);
    expect(h.navigate).not.toHaveBeenCalled();
  });
});

describe('collectionTourEditorModel', () => {
  it('names the editor’s paths and frames the tour, else the list’s places with a spot', () => {
    expect(collectionTourEditorPath(3)).toBe('/places/3/tours/new');
    expect(collectionTourEditorPath(3, 8)).toBe('/places/3/tours/8/edit');
    expect(editorFocusPoints([{ lat: 1, lng: 2 }], [{ lat: 5, lng: 6 }])).toEqual([[1, 2]]);
    expect(
      editorFocusPoints(
        [],
        [
          { lat: 5, lng: 6 },
          { lat: null, lng: null },
        ]
      )
    ).toEqual([[5, 6]]);
  });
});
