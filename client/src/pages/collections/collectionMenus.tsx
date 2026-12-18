import { DownloadCloud, FileDown, PenLine, Plus } from 'lucide-react';
import type { MenuEntry } from '../../components/shared/EntryMenu';
import type { TranslationFn } from '../../types';
import type { useCollections } from './useCollections';

type CollectionsView = ReturnType<typeof useCollections>;

export type CollectionMenuSource = Pick<
  CollectionsView,
  'activeId' | 'canEdit' | 'setShowAddPlace' | 'setShowImport' | 'setShowImportFile' | 'toursOn' | 'openTourEditor'
>;

export interface CollectionMenus {
  add: MenuEntry[];
  import: MenuEntry[];
}

/**
 * What the Add and Import menus of a saved-places list offer. Only a real list
 * the user can edit has entries: the "All saved" union has no single list to
 * add to. A further entry is one more line in its menu. A new tour is planned
 * in the list only while Tours is on.
 */
export function collectionMenus(c: CollectionMenuSource, t: TranslationFn): CollectionMenus {
  if (typeof c.activeId !== 'number' || !c.canEdit) return { add: [], import: [] };
  return {
    add: [
      {
        key: 'place',
        icon: <Plus size={14} strokeWidth={2} />,
        label: t('collections.addPlace'),
        run: () => c.setShowAddPlace(true),
      },
      ...(c.toursOn
        ? [
            {
              key: 'tour',
              icon: <PenLine size={14} strokeWidth={2} />,
              label: t('tours.planner.newTour'),
              run: c.openTourEditor,
            },
          ]
        : []),
    ],
    import: [
      {
        key: 'trip',
        icon: <DownloadCloud size={14} strokeWidth={2} />,
        label: t('collections.importFromTrip'),
        run: () => c.setShowImport(true),
      },
      {
        key: 'file',
        icon: <FileDown size={14} strokeWidth={2} />,
        label: t('collections.file.importButton'),
        run: () => c.setShowImportFile(true),
      },
    ],
  };
}
