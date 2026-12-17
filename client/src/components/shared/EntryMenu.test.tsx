import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '../../../tests/helpers/render';
import { EntryMenuPanel, type MenuEntry } from './EntryMenu';
import { usePopoverList } from './usePopoverList';

// FE-COMP-ENTRYMENU-001 to FE-COMP-ENTRYMENU-002

function Harness({ entries }: { entries: MenuEntry[] }) {
  const list = usePopoverList(0);
  const { toggle, triggerRef } = list;
  return (
    <>
      <button ref={triggerRef} type="button" onClick={toggle}>
        trigger
      </button>
      <EntryMenuPanel list={list} label="Things" entries={entries} />
    </>
  );
}

const entry = (key: string, run = vi.fn()): MenuEntry => ({ key, icon: null, label: `Entry ${key}`, run });

describe('EntryMenuPanel', () => {
  it('FE-COMP-ENTRYMENU-001: shows one line per entry, named by the menu label', () => {
    render(<Harness entries={[entry('a'), entry('b')]} />);
    expect(screen.queryByRole('group')).toBeNull();
    fireEvent.click(screen.getByText('trigger'));
    const group = screen.getByRole('group', { name: 'Things' });
    expect(group.textContent).toBe('Entry aEntry b');
  });

  it('FE-COMP-ENTRYMENU-002: picking an entry runs it inside the click and closes the list', () => {
    const run = vi.fn();
    render(<Harness entries={[entry('a', run), entry('b')]} />);
    fireEvent.click(screen.getByText('trigger'));
    fireEvent.click(screen.getByText('Entry a'));
    expect(run).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('group')).toBeNull();
  });
});
