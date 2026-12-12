import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { GripVertical } from 'lucide-react';
import { cn } from '../../utils/helpers';
import { moveItem } from '../../utils/rowOrder';

interface DragState {
  id: string;
  from: number;
  to: number;
}

const EDGE = 64;
const SCROLL_STEP = 12;

/**
 * Drag-and-drop reordering of table rows by a handle. Works with a mouse,
 * a finger (pointer events, the handle has `touch-action: none`) and the
 * keyboard (arrow keys on the focused handle). Rows move live while dragging;
 * `onReorder` gets the new id order once the handle is released.
 */
export function useSortableRows(ids: readonly string[], onReorder?: (ids: string[]) => void) {
  const rowElements = useRef(new Map<string, HTMLElement>());
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const idsRef = useRef(ids);
  idsRef.current = ids;

  const update = useCallback((next: DragState | null) => {
    dragRef.current = next;
    setDrag(next);
  }, []);

  // A list that changes under a drag (a refresh) cancels the drag.
  useEffect(() => {
    if (dragRef.current && !ids.includes(dragRef.current.id)) update(null);
  }, [ids, update]);

  const registerRow = useCallback(
    (id: string) => (element: HTMLElement | null) => {
      if (element) rowElements.current.set(id, element);
      else rowElements.current.delete(id);
    },
    [],
  );

  /** Index the dragged row should take: rows whose middle is above the pointer. */
  const targetIndex = (clientY: number, dragId: string) => {
    let index = 0;
    for (const id of idsRef.current) {
      if (id === dragId) continue;
      const rect = rowElements.current.get(id)?.getBoundingClientRect();
      if (rect && rect.top + rect.height / 2 < clientY) index += 1;
    }
    return index;
  };

  const finish = (commit: boolean) => {
    const current = dragRef.current;
    update(null);
    if (commit && current && current.from !== current.to && onReorder) {
      onReorder(moveItem(idsRef.current, current.from, current.to));
    }
  };

  const handleProps = (id: string, label: string) => ({
    'aria-label': `تغيير ترتيب ${label}: اسحب لأعلى أو لأسفل، أو استخدم الأسهم`,
    title: 'اسحب لتغيير الترتيب',
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (!onReorder || event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      const from = idsRef.current.indexOf(id);
      if (from >= 0) update({ id, from, to: from });
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const current = dragRef.current;
      if (!current || current.id !== id) return;
      if (event.clientY < EDGE) window.scrollBy(0, -SCROLL_STEP);
      else if (event.clientY > window.innerHeight - EDGE) window.scrollBy(0, SCROLL_STEP);
      const to = targetIndex(event.clientY, id);
      if (to !== current.to) update({ ...current, to });
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      const current = dragRef.current;
      // Use the release point too: a fast drag may end without a last move.
      if (current && current.id === id) {
        dragRef.current = { ...current, to: targetIndex(event.clientY, id) };
      }
      finish(true);
    },
    onPointerCancel: () => finish(false),
    onLostPointerCapture: () => {
      if (dragRef.current?.id === id) finish(true);
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (!onReorder) return;
      const from = idsRef.current.indexOf(id);
      const to =
        event.key === 'ArrowUp' ? from - 1 : event.key === 'ArrowDown' ? from + 1 : -1;
      if (to < 0 || to >= idsRef.current.length || from < 0) return;
      event.preventDefault();
      onReorder(moveItem(idsRef.current, from, to));
    },
  });

  /** Ids in the order to render: the live preview while dragging. */
  const displayIds = drag ? moveItem(ids, drag.from, drag.to) : [...ids];

  return {
    displayIds,
    draggingId: drag?.id ?? null,
    registerRow,
    handleProps,
  };
}

type HandleProps = ReturnType<ReturnType<typeof useSortableRows>['handleProps']>;

/** The ⋮⋮ handle shown at the start of a sortable row. */
export function DragHandle({ active, ...props }: HandleProps & { active?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        'grid h-8 w-5 shrink-0 cursor-grab touch-none select-none place-items-center rounded-md text-stone-400 transition hover:bg-stone-200/70 hover:text-stone-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 active:cursor-grabbing print:hidden',
        active && 'cursor-grabbing bg-teal-100 text-teal-700',
      )}
    >
      <GripVertical className="h-4 w-4" />
    </button>
  );
}
