'use client';

import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type DragEvent } from 'react';
import { moveRowTo, rowDrop, rowStepTarget, type RowRules } from '../../lib/purchase-row-order';

// 발주서 줄 순서 바꾸기 on screen (app/lib/purchase-row-order.ts): ⋮⋮ to drag a row with the mouse, ↑ ↓ for touch and the
// keyboard. Every 발주서 table uses it while it is edited; the printed ones never do.

const DRAG_TYPE = 'application/x-weve-purchase-row';
const BUTTON = 'rounded border border-[#d5dde2] bg-white p-0.5 text-[#4d5d66] enabled:hover:border-[#38a9bd] enabled:hover:text-[#1d6d7b] disabled:opacity-30';
// Where the dragged rows will land. On the cells, not the row: their inputs would cover a line drawn on it.
const LINE = '[&>td]:relative [&>td]:after:pointer-events-none [&>td]:after:absolute [&>td]:after:inset-x-0 [&>td]:after:z-10 [&>td]:after:h-[3px] [&>td]:after:bg-[#38a9bd]';
const LINE_ABOVE = `${LINE} [&>td]:after:top-0`;
const LINE_BELOW = `${LINE} [&>td]:after:bottom-0`;

export type RowOrder = {
  // Goes on the <tr>. A row drawn as two <tr>s names each half.
  row: (index: number, half?: 'first' | 'last') => { className: string; onDragOver?: (event: DragEvent) => void; onDrop?: (event: DragEvent) => void };
  // The ⋮⋮ ↑ ↓ of a row; name is read out with them.
  controls: (index: number, name: string) => React.ReactNode;
};

export function useRowOrder<T extends { id: string }>(rows: T[], rules: RowRules<T>, onChange?: (rows: T[]) => void): RowOrder {
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  // The button that moved a row: the row's elements move with it, which drops the focus, so it is given back.
  const pressed = useRef<{ id: string; delta: -1 | 1 } | null>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  useLayoutEffect(() => {
    if (!pressed.current) return;
    const { id, delta } = pressed.current;
    pressed.current = null;
    const same = buttons.current.get(`${id}:${delta}`);
    (same && !same.disabled ? same : buttons.current.get(`${id}:${-delta}`))?.focus();
  }, [rows]);

  const drop = drag && rowDrop(rows, drag.from, drag.over, rules);
  const lineAt = drop ? (drop.before ? drop.target.start : drop.target.end + 1) : -1;

  const step = (index: number, delta: -1 | 1) => {
    const target = rowStepTarget(rows, index, delta, rules);
    if (target === null) return;
    pressed.current = { id: rows[index].id, delta };
    onChange?.(moveRowTo(rows, index, target, rules));
  };

  return {
    row: (index, half) => {
      if (!onChange) return { className: '' };
      const moving = drop && index >= drop.moving.start && index <= drop.moving.end;
      const above = lineAt === index && half !== 'last';
      const below = lineAt === rows.length && index === rows.length - 1 && half !== 'first';
      return {
        className: [moving ? 'opacity-40' : '', above ? LINE_ABOVE : below ? LINE_BELOW : ''].filter(Boolean).join(' '),
        onDragOver: (event) => {
          if (!drag) return;
          if (drag.over !== index) setDrag({ ...drag, over: index });
          if (!rowDrop(rows, drag.from, index, rules)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
        },
        onDrop: (event) => {
          if (!drag) return;
          event.preventDefault();
          setDrag(null);
          const next = moveRowTo(rows, drag.from, index, rules);
          if (next !== rows) onChange(next);
        },
      };
    },
    controls: (index, name) => {
      if (!onChange || rows.length < 2) return null;
      const id = rows[index].id;
      const stepButton = (delta: -1 | 1) => {
        const label = `${name} ${delta < 0 ? '위로' : '아래로'} 옮기기`;
        return (
          <button
            type="button"
            ref={(element) => {
              if (element) buttons.current.set(`${id}:${delta}`, element);
              else buttons.current.delete(`${id}:${delta}`);
            }}
            disabled={rowStepTarget(rows, index, delta, rules) === null}
            onClick={() => step(index, delta)}
            title={label}
            aria-label={label}
            className={BUTTON}
          >
            {delta < 0 ? <ArrowUp size={13} /> : <ArrowDown size={13} />}
          </button>
        );
      };
      return (
        // A double click on ↑ is two steps, not the row's own double click (수정).
        <span className="inline-flex items-center gap-1 align-middle" onDoubleClick={(event) => event.stopPropagation()}>
          <span
            draggable
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData(DRAG_TYPE, id);
              setDrag({ from: index, over: index });
            }}
            onDragEnd={() => setDrag(null)}
            title="끌어서 순서 바꾸기"
            className="cursor-grab text-[#8a979f] active:cursor-grabbing pointer-coarse:hidden"
          >
            <GripVertical size={15} />
          </span>
          {stepButton(-1)}
          {stepButton(1)}
        </span>
      );
    },
  };
}
