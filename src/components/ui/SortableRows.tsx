import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { flushSync } from 'react-dom';
import { GripVertical } from 'lucide-react';
import { cn } from '../../utils/helpers';
import { moveItem } from '../../utils/rowOrder';

/** Everything about the drag in progress; kept out of React state. */
interface DragSession {
  id: string;
  pointerId: number;
  from: number;
  to: number;
  /** Ids in their order at drag start. */
  order: string[];
  elements: HTMLElement[];
  /** Page-space middle of each row at drag start (before any transform). */
  mids: number[];
  heights: number[];
  startPageY: number;
  lastClientY: number;
  frame: number;
  settling: boolean;
}

const EDGE = 72;
const MAX_SCROLL_STEP = 18;
const SHIFT_TRANSITION = 'transform 200ms cubic-bezier(0.2, 0, 0, 1)';
const SETTLE_MS = 180;

/**
 * Drag-and-drop reordering of table rows by a handle. The dragged row follows
 * the pointer and the other rows slide out of its way (CSS transforms written
 * straight to the DOM every frame, so the table does not re-render while
 * dragging). On release the row glides into its slot and `onReorder` gets the
 * new id order. Works with a mouse, a finger (`touch-action: none` on the
 * handle) and the keyboard (arrow keys on the focused handle).
 */
export function useSortableRows(ids: readonly string[], onReorder?: (ids: string[]) => void) {
  const rowElements = useRef(new Map<string, HTMLElement>());
  const sessionRef = useRef<DragSession | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const idsRef = useRef(ids);
  idsRef.current = ids;
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;

  const registerRow = useCallback(
    (id: string) => (element: HTMLElement | null) => {
      if (element) rowElements.current.set(id, element);
      else rowElements.current.delete(id);
    },
    [],
  );

  const clearStyles = (session: DragSession) => {
    for (const element of session.elements) {
      element.style.transition = 'none';
      element.style.transform = '';
      element.style.willChange = '';
    }
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    // Let the class-based transitions come back after this frame.
    requestAnimationFrame(() => {
      for (const element of session.elements) element.style.transition = '';
    });
  };

  const end = useCallback((commit: boolean) => {
    const session = sessionRef.current;
    if (!session) return;
    cancelAnimationFrame(session.frame);
    sessionRef.current = null;
    // Render the new order and drop the transforms in the same frame, so the
    // old order never flashes between the glide and the re-render.
    flushSync(() => {
      setDraggingId(null);
      if (commit && session.from !== session.to) {
        onReorderRef.current?.(moveItem(session.order, session.from, session.to));
      }
    });
    clearStyles(session);
  }, []);

  // A list that changes under a drag (a refresh) cancels the drag.
  useEffect(() => {
    const session = sessionRef.current;
    if (session && session.order.join('|') !== ids.join('|')) end(false);
  }, [end, ids]);

  // Never leave styles behind if the table unmounts mid-drag.
  useEffect(() => () => end(false), [end]);

  /** Applies the current pointer position: dragged row offset, shifts, target. */
  const applyFrame = (session: DragSession) => {
    const delta = session.lastClientY + window.scrollY - session.startPageY;
    const center = session.mids[session.from] + delta;

    let to = 0;
    session.mids.forEach((mid, index) => {
      if (index !== session.from && mid < center) to += 1;
    });
    session.to = to;

    const draggedHeight = session.heights[session.from];
    session.elements.forEach((element, index) => {
      if (index === session.from) {
        element.style.transform = `translate3d(0, ${delta}px, 0)`;
        return;
      }
      let shift = 0;
      if (session.from < to && index > session.from && index <= to) shift = -draggedHeight;
      else if (to < session.from && index >= to && index < session.from) shift = draggedHeight;
      const next = shift === 0 ? '' : `translate3d(0, ${shift}px, 0)`;
      if (element.style.transform !== next) element.style.transform = next;
    });
  };

  const tick = () => {
    const session = sessionRef.current;
    if (!session || session.settling) return;
    // Scroll the page while the pointer rests near the top or bottom edge.
    const y = session.lastClientY;
    if (y < EDGE) {
      window.scrollBy(0, -Math.ceil(((EDGE - y) / EDGE) * MAX_SCROLL_STEP));
    } else if (y > window.innerHeight - EDGE) {
      window.scrollBy(0, Math.ceil(((y - (window.innerHeight - EDGE)) / EDGE) * MAX_SCROLL_STEP));
    }
    applyFrame(session);
    session.frame = requestAnimationFrame(tick);
  };

  const start = (id: string, pointerId: number, clientY: number) => {
    const order = [...idsRef.current];
    const elements = order.map((key) => rowElements.current.get(key));
    if (elements.some((element) => !element)) return;
    const rows = elements as HTMLElement[];
    const from = order.indexOf(id);
    if (from < 0) return;

    const rects = rows.map((element) => element.getBoundingClientRect());
    rows.forEach((element, index) => {
      element.style.willChange = 'transform';
      element.style.transition = index === from ? 'none' : SHIFT_TRANSITION;
    });
    document.body.style.cursor = 'grabbing';
    document.body.style.userSelect = 'none';

    sessionRef.current = {
      id,
      pointerId,
      from,
      to: from,
      order,
      elements: rows,
      mids: rects.map((rect) => rect.top + window.scrollY + rect.height / 2),
      heights: rects.map((rect) => rect.height),
      startPageY: clientY + window.scrollY,
      lastClientY: clientY,
      frame: 0,
      settling: false,
    };
    setDraggingId(id);
    sessionRef.current.frame = requestAnimationFrame(tick);
  };

  /** Glides the dragged row into its slot, then saves the new order. */
  const release = (clientY: number) => {
    const session = sessionRef.current;
    if (!session || session.settling) return;
    session.lastClientY = clientY;
    cancelAnimationFrame(session.frame);
    applyFrame(session);
    session.settling = true;

    const { from, to, heights } = session;
    let offset = 0;
    if (to > from) for (let i = from + 1; i <= to; i += 1) offset += heights[i];
    else for (let i = to; i < from; i += 1) offset -= heights[i];

    const dragged = session.elements[from];
    dragged.style.transition = `transform ${SETTLE_MS}ms cubic-bezier(0.2, 0, 0, 1)`;
    dragged.style.transform = offset === 0 ? 'translate3d(0, 0, 0)' : `translate3d(0, ${offset}px, 0)`;
    window.setTimeout(() => {
      if (sessionRef.current === session) end(true);
    }, SETTLE_MS);
  };

  const handleProps = (id: string, label: string) => ({
    'aria-label': `تغيير ترتيب ${label}: اسحب لأعلى أو لأسفل، أو استخدم الأسهم`,
    title: 'اسحب لتغيير الترتيب',
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (!onReorder || event.button !== 0 || sessionRef.current) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      start(id, event.pointerId, event.clientY);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const session = sessionRef.current;
      if (session && session.id === id && session.pointerId === event.pointerId) {
        session.lastClientY = event.clientY;
      }
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      const session = sessionRef.current;
      if (session && session.id === id && session.pointerId === event.pointerId) {
        release(event.clientY);
      }
    },
    onPointerCancel: () => {
      if (sessionRef.current?.id === id && !sessionRef.current.settling) end(false);
    },
    onLostPointerCapture: () => {
      const session = sessionRef.current;
      if (session?.id === id && !session.settling) release(session.lastClientY);
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (!onReorder || sessionRef.current) return;
      const from = idsRef.current.indexOf(id);
      const to =
        event.key === 'ArrowUp' ? from - 1 : event.key === 'ArrowDown' ? from + 1 : -1;
      if (to < 0 || to >= idsRef.current.length || from < 0) return;
      event.preventDefault();
      onReorder(moveItem(idsRef.current, from, to));
    },
  });

  return {
    /** Ids in render order (rows move with transforms while dragging). */
    displayIds: [...ids],
    draggingId,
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
