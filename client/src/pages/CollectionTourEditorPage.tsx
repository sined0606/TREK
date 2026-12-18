import Navbar from '../components/Layout/Navbar';
import ErrorBoundary from '../components/shared/ErrorBoundary';
import { TourPlannerRail } from '../components/Tours/planner/TourPlannerPanels';
import { useTranslation } from '../i18n';
import { useCollectionTourEditor } from './collectionTourEditor/useCollectionTourEditor';
import { TourPlannerMapStage } from './tripPlanner/TourPlannerMapStage';

/** The rail's fixed width beside the map; the list's editor has no resize handle. */
const RAIL_PX = 400;

/**
 * The tour editor of a saved-places list on the desktop: the tour planner's
 * rail fixed beside its map, with no trip. A new tour or a kept one is planned
 * here, and the list is back once it is saved or left.
 */
export default function CollectionTourEditorPage() {
  const { t } = useTranslation();
  const { listName, canEdit, editorOpen, tourPlanner, tourMap, locationSearch, mapTileUrl, backToList } =
    useCollectionTourEditor();
  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden">
      <Navbar tripTitle={listName || undefined} showBack onBack={backToList} />
      <div className="absolute inset-x-0 bottom-0" style={{ top: 'var(--nav-h)' }}>
        <ErrorBoundary boundaryId="collection-tour-editor">
          <TourPlannerMapStage
            tripId={null}
            mapTileUrl={mapTileUrl}
            leftHidden={false}
            rightHidden={false}
            t={t}
            tourPlanner={tourPlanner}
            tourMap={tourMap}
            locationSearch={locationSearch}
            canPlaceEdit={canEdit}
            leftPanelPx={RAIL_PX}
            rightPanelPx={0}
          />
          <div className="absolute bottom-[10px] start-[10px] top-[10px] z-20" style={{ width: RAIL_PX }}>
            <div
              className="trek-desktop-panel trek-tour-panel flex h-full flex-col overflow-hidden rounded-2xl bg-surface"
              style={{ boxShadow: 'var(--sidebar-shadow)' }}
            >
              {editorOpen ? (
                <TourPlannerRail planner={tourPlanner} canEdit={canEdit} canAssign={false} desktopLayout />
              ) : (
                <p className="p-4 text-content-muted" role="status">
                  {t('common.loading')}
                </p>
              )}
            </div>
          </div>
        </ErrorBoundary>
      </div>
    </div>
  );
}
