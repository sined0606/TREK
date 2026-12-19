import type { CollectionPlace, TourCreateResponse } from '@trek/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useShallow } from 'zustand/react/shallow';
import { useToast } from '../../components/shared/Toast';
import { usePaddleObstacleSync } from '../../components/Tours/paddle/usePaddleObstacleSync';
import type { TourPlannerList } from '../../components/Tours/planner/tourPlannerSource';
import { useTourPlanner } from '../../components/Tours/planner/useTourPlanner';
import { OFM_POSITRON } from '../../constants/mapDefaults';
import { useTileUrl } from '../../hooks/useTileUrl';
import { useTranslation } from '../../i18n';
import { collectionToursRepo } from '../../repo/collectionToursRepo';
import { OnlineOnlyError } from '../../repo/onlineOnly';
import { useAddonStore } from '../../store/addonStore';
import { useAuthStore } from '../../store/authStore';
import { useCollectionStore } from '../../store/collectionStore';
import { usePaddleObstacleStore } from '../../store/paddleObstacleStore';
import { collectionRoleOf } from '../../utils/collectionAccess';
import { placesPath } from '../../utils/placesRoutes';
import { paddleLineOf } from '../tripPlanner/tourMapFocus';
import type { TourStageMap } from '../tripPlanner/TourPlannerMapStage';
import { useMapLocationSearch } from '../tripPlanner/useMapLocationSearch';
import { useTourMapLines } from '../tripPlanner/useTourMapLines';
import { canEditList, editorFocusPoints, editorRouteIds } from './collectionTourEditorModel';

/** The editor shows no wanderer trail and no import being converted, only the tour it plans. */
const NO_WANDERER = { open: false, line: null };
const NO_CONVERSION = { line: null };
const NO_PLACES: CollectionPlace[] = [];

type ListStatus = 'loading' | 'ready' | 'failed';

/**
 * The list the editor plans in, from the collection store: read when the store
 * does not hold it as the open list (a link opened directly), and with it the
 * members that say the user's role.
 */
function useEditorList(listId: number) {
  const [status, setStatus] = useState<ListStatus>('loading');
  useEffect(() => {
    if (!Number.isInteger(listId)) return;
    let cancelled = false;
    const store = useCollectionStore.getState();
    const loads: Promise<void>[] = [];
    if (!store.collections.some((list) => list.id === listId)) loads.push(store.loadAll());
    if (store.activeId !== listId) loads.push(store.setActive(listId));
    Promise.all(loads).then(
      () => {
        if (cancelled) return;
        const now = useCollectionStore.getState();
        setStatus(now.activeId === listId && now.collections.some((list) => list.id === listId) ? 'ready' : 'failed');
      },
      // Not readable now (offline, or no longer the user's): the list page says why.
      () => {
        if (!cancelled) setStatus('failed');
      }
    );
    return () => {
      cancelled = true;
    };
  }, [listId]);
  const { collection, members, places } = useCollectionStore(
    useShallow((state) => {
      const open = state.activeId === listId;
      return {
        collection: state.collections.find((list) => list.id === listId) ?? null,
        members: open ? state.members : null,
        places: open ? state.places : NO_PLACES,
      };
    })
  );
  const userId = useAuthStore((state) => state.user?.id);
  const role = collection && members ? collectionRoleOf(collection.is_owner ?? false, members, userId) : null;
  return {
    status: Number.isInteger(listId) ? status : 'failed',
    name: collection?.name ?? '',
    canEdit: canEditList(role),
    places,
  };
}

/**
 * The desktop's tour editor of a saved-places list: the trip's tour planner in
 * its list mode, planning a new tour (`/places/:id/tours/new`) or editing a
 * kept one (`/places/:id/tours/:tourId/edit`). It goes back to the list when
 * the list is not the user's to edit, Tours is off, the tour cannot be opened,
 * the planner is left (back, discard) or a save went through.
 */
export function useCollectionTourEditor() {
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const { listId, tourId } = editorRouteIds(useParams<{ id: string; tourId: string }>());
  const list = useEditorList(listId);
  // Off only once the instance's addons are known, as the route guard reads them.
  const toursOff = useAddonStore((state) => state.loaded && !state.isEnabled('tours'));
  const badTour = tourId !== null && !Number.isInteger(tourId);
  const backToList = useCallback(
    () => void navigate(placesPath(Number.isInteger(listId) ? listId : 'saved'), { replace: true }),
    [listId, navigate]
  );

  // Saving needs a connection, as the list itself does; the planner keeps the draft and says the save failed.
  const offlineNotice = useCallback(
    (failure: unknown): never => {
      if (failure instanceof OnlineOnlyError) toast.error(t('tours.collection.offline'));
      throw failure;
    },
    [t, toast]
  );
  const plannerList = useMemo<TourPlannerList>(
    () => ({
      create: (payload) => collectionToursRepo.plan(listId, payload).catch(offlineNotice),
      update: (placeId, payload) => collectionToursRepo.update(listId, placeId, payload).catch(offlineNotice),
      detail: (placeId, signal) => collectionToursRepo.planDetail(listId, placeId, signal),
    }),
    [listId, offlineNotice]
  );
  const listName = list.name;
  const onSaved = useCallback(
    (result: TourCreateResponse) => {
      // A new tour, or an edit saved as a tour of its own, is kept beside the others.
      if (result.tour.place_id !== tourId)
        toast.success(t('tours.collection.kept', { name: result.tour.name, list: listName }));
      else toast.success(t('tours.planner.saved'));
      // The list stays the active one, so its page would not read its places again: the tour's place is read here.
      void useCollectionStore.getState().refreshActive();
      backToList();
    },
    [backToList, listName, t, toast, tourId]
  );
  const tourPlanner = useTourPlanner({
    tripId: null,
    list: plannerList,
    canEdit: list.canEdit,
    canAssign: false,
    onSaved,
  });

  const refused = list.status === 'failed' || (list.status === 'ready' && !list.canEdit) || toursOff || badTour;
  useEffect(() => {
    if (refused) backToList();
  }, [backToList, refused]);

  // The planner starts once the list says the user may edit it: a new draft, or the kept tour opened.
  const mountedRef = useRef(true);
  const startedRef = useRef(false);
  const ready = list.status === 'ready' && list.canEdit && !refused;
  const { startNewTour, openTour } = tourPlanner;
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  useEffect(() => {
    if (!ready || startedRef.current) return;
    startedRef.current = true;
    if (tourId === null) {
      startNewTour();
      return;
    }
    void openTour({ place_id: tourId }).then((opened) => {
      if (opened || !mountedRef.current) return;
      toast.error(t('tours.planner.openFailed'));
      backToList();
    });
  }, [backToList, openTour, ready, startNewTour, t, toast, tourId]);

  // Once a tour is open, the planner back at nothing open (back, discard) is the way out to the list.
  const neutral = tourPlanner.mode.type === 'neutral';
  const openedRef = useRef(false);
  useEffect(() => {
    if (!neutral) openedRef.current = true;
    else if (openedRef.current) backToList();
  }, [backToList, neutral]);

  usePaddleObstacleSync(paddleLineOf(tourPlanner), true);
  const { drawn, offered } = useTourMapLines(tourPlanner, NO_WANDERER, NO_CONVERSION);
  const paddleFocus = usePaddleObstacleStore((state) => state.focus);
  const focusPoints = useMemo(
    () => editorFocusPoints(tourPlanner.waypoints, list.places),
    [list.places, tourPlanner.waypoints]
  );
  const { mapFocusPoints, mapFocusKey, locationSearch } = useMapLocationSearch(
    tourPlanner.mapFocusKey,
    focusPoints,
    paddleFocus
  );
  const mapTileUrl = useTileUrl(OFM_POSITRON);
  const tourMap: TourStageMap = {
    route: drawn.route,
    routeWalking: drawn.walking,
    routeColors: drawn.colors,
    variantLines: drawn.overlays,
    previewPoints: null,
    focusPoints: offered.frame?.points ?? mapFocusPoints,
    focusKey: offered.frame?.key ?? mapFocusKey,
  };

  return {
    listName,
    canEdit: list.canEdit,
    // The rail shows the editor once a tour is open; until then the page waits.
    editorOpen: !neutral,
    tourPlanner,
    tourMap,
    locationSearch,
    mapTileUrl,
    backToList,
  };
}
