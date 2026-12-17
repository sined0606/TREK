import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { EntryMenuPanel, type MenuEntry } from '../shared/EntryMenu';
import { Tooltip } from '../shared/Tooltip';
import { usePopoverList } from '../shared/usePopoverList';

export type CollectionActionVariant = 'add' | 'icon' | 'cta' | 'cta-ghost';

const CLASS_OF: Record<CollectionActionVariant, string> = {
  add: 'col-filter-btn col-filter-add',
  icon: 'col-filter-btn col-filter-icon',
  cta: 'col-cta',
  'cta-ghost': 'col-cta col-cta-ghost',
};

const ROW_HEIGHT = 36;

/**
 * A button that adds or imports something to a saved-places list. With several
 * entries it opens a menu of them; with one it is no menu, and the button runs
 * that entry and carries its label; with none it is not drawn.
 */
export function CollectionActionMenu({
  entries,
  label,
  icon,
  variant,
  testId,
}: {
  entries: MenuEntry[];
  /** The menu's name, shown while it holds more than one entry. */
  label: string;
  icon: ReactNode;
  variant: CollectionActionVariant;
  testId?: string;
}) {
  const list = usePopoverList(0, { estimatedHeight: 8 + ROW_HEIGHT * entries.length });
  const { open, toggle, triggerRef } = list;
  if (entries.length === 0) return null;

  const single = entries.length === 1 ? entries[0] : null;
  const name = single ? single.label : label;
  const compact = variant === 'add' || variant === 'icon';
  const button = (
    <button
      ref={triggerRef}
      type="button"
      data-testid={testId}
      onClick={single ? single.run : toggle}
      className={open ? `${CLASS_OF[variant]} open` : CLASS_OF[variant]}
      aria-label={compact ? name : undefined}
      aria-haspopup={single ? undefined : 'true'}
      aria-expanded={single ? undefined : open}
    >
      {icon}
      {!compact && name}
      {!compact && !single && <ChevronDown size={14} />}
    </button>
  );

  return (
    <>
      {compact ? <Tooltip label={name}>{button}</Tooltip> : button}
      {!single && <EntryMenuPanel list={list} label={label} entries={entries} className="min-w-[220px]" />}
    </>
  );
}
