import type { ReactNode } from 'react';
import { PopoverItem } from '../Packing/PackingPopover';
import { PopoverListPanel } from './dialogParts';
import type { usePopoverList } from './usePopoverList';

/** One line of an entry menu: what it is called and what picking it does. */
export interface MenuEntry {
  key: string;
  icon: ReactNode;
  label: string;
  run: () => void;
}

/**
 * The open list of an entry menu, one line per entry, for a `usePopoverList` button.
 * Adding an entry to a menu is adding it to `entries`.
 */
export function EntryMenuPanel({
  list,
  label,
  entries,
  className,
}: {
  list: ReturnType<typeof usePopoverList>;
  /** The menu's name for a screen reader. */
  label: string;
  entries: MenuEntry[];
  className?: string;
}) {
  // Run inside the click that picked it: the file picker opens only from a user's own tap.
  const pick = (entry: MenuEntry) => {
    list.close();
    entry.run();
  };

  return (
    <PopoverListPanel list={list} label={label} className={className}>
      {entries.map((entry) => (
        <PopoverItem key={entry.key} icon={entry.icon} label={entry.label} onClick={() => pick(entry)} />
      ))}
    </PopoverListPanel>
  );
}
