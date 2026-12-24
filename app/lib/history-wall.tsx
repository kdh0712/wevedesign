'use client';

// 홈페이지 연혁 벽 (시안 I). The same wall is drawn on the homepage and, with `editor`, in the manager, where each year's
// block can be dragged: left/right sets where it sits on the line, up/down sets the side and the length of its line.
// Layout rules live in history-wall-rules.ts; styles in app/globals.css (.history-wall).

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { historyEndSide, historyInReadingOrder, placeDraggedBlock, type MeasuredBlock, type HistoryItem, type HistorySide } from './history-wall-rules';

type HistoryWallProps = {
  items: HistoryItem[];
  startYear: string;
  startText: string;
  endYear: string;
  endText: string;
  /** Homepage: a list of years on tablets and a vertical line on phones, by the wall's own width. Off in the editor. */
  responsive?: boolean;
  photoSrc?: (src: string) => string;
  editor?: {
    selectedKey: string;
    onSelect: (key: string) => void;
    onMove: (key: string, patch: { x: number; side: HistorySide; len: number }) => void;
  };
};

const MIN_TOP = 150;
const MIN_BOTTOM = 150;
/** .hw-blk padding: the text starts this far right of its thin line. */
const BLOCK_INDENT = 12;

export function HistoryWall({ items, startYear, startText, endYear, endText, responsive = false, photoSrc, editor }: HistoryWallProps) {
  const ordered = historyInReadingOrder(items);
  const lastKey = ordered[ordered.length - 1]?.key;
  const boardRef = useRef<HTMLDivElement | null>(null);
  const blockRefs = useRef(new Map<string, HTMLDivElement>());
  const endRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ key: string; grabX: number; grabY: number; moved: boolean } | null>(null);
  const [regions, setRegions] = useState({ top: 320, bottom: 240 });
  const [endSide, setEndSide] = useState<HistorySide>('down');
  const [, setBoardWidth] = useState(0);

  // Turning a tablet can switch between the list and the wall: a new width draws again, so the wall is measured again.
  useEffect(() => {
    const board = boardRef.current;
    if (!board || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setBoardWidth(board.offsetWidth));
    observer.observe(board);
    return () => observer.disconnect();
  }, []);

  // The wall is as tall as its tallest year above the line plus its tallest year below (block + line), so nothing is cut.
  useLayoutEffect(() => {
    let top = MIN_TOP;
    let bottom = MIN_BOTTOM;
    const wallWidth = boardRef.current?.offsetWidth || 0;
    const measured: MeasuredBlock[] = [];
    for (const item of ordered) {
      const block = blockRefs.current.get(item.key);
      const height = block?.offsetHeight || 0;
      const need = item.len + height + 20;
      if (block) {
        // The block itself is always 180px wide; what matters is how far its longest line reaches.
        const width = Math.max(0, ...Array.from(block.children, (child) => (child as HTMLElement).offsetWidth)) + BLOCK_INDENT;
        measured.push({ side: item.side, left: (item.x / 100) * wallWidth, width, len: item.len, height });
      }
      if (item.side === 'up') top = Math.max(top, need);
      else bottom = Math.max(bottom, need);
    }
    setRegions((current) => (current.top === top && current.bottom === bottom ? current : { top, bottom }));
    if (endRef.current) setEndSide(historyEndSide(measured, wallWidth, { width: endRef.current.offsetWidth, height: endRef.current.offsetHeight }));
  });

  const startDrag = (event: PointerEvent<HTMLDivElement>, key: string) => {
    if (!editor) return;
    const block = blockRefs.current.get(key);
    if (!block) return;
    const rect = block.getBoundingClientRect();
    dragRef.current = { key, grabX: event.clientX - rect.left, grabY: event.clientY - rect.top, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
    editor.onSelect(key);
  };

  const moveDrag = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const board = boardRef.current;
    const block = drag ? blockRefs.current.get(drag.key) : undefined;
    if (!editor || !drag || !board || !block || event.buttons !== 1) return;
    const boardRect = board.getBoundingClientRect();
    drag.moved = true;
    editor.onMove(
      drag.key,
      placeDraggedBlock({
        // The block sits 12px right of its line (padding), so the line follows the block's left edge.
        blockLeft: event.clientX - boardRect.left - drag.grabX - 1,
        blockTop: event.clientY - boardRect.top - drag.grabY,
        blockHeight: block.offsetHeight,
        wallWidth: boardRect.width,
        axisY: regions.top,
      }),
    );
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const style = { '--hw-top': `${regions.top}px`, '--hw-bottom': `${regions.bottom}px` } as CSSProperties;

  return (
    <div className={`history-wall${responsive ? ' is-responsive' : ''}${editor ? ' is-editing' : ''}`}>
      <div className="hw-scroll">
        <div className="hw-board" ref={boardRef} style={style}>
          <div className="hw-axis" aria-hidden="true" />
          <div className="hw-end hw-start">
            <b>{startYear}</b>
            {startText && <span>{startText}</span>}
          </div>
          <ol className="hw-items">
            {ordered.map((item) => {
              const photo = item.photo ? (photoSrc ? photoSrc(item.photo) : item.photo) : '';
              // While a site list is being typed in the manager it can hold blank lines; only names are drawn.
              const sites = item.sites.map((site) => site.trim()).filter(Boolean);
              const image = photo ? <img src={photo} alt={sites[0] ? `${item.year} ${sites[0]}` : item.year} loading="lazy" draggable={false} /> : null;
              const selected = editor?.selectedKey === item.key;
              return (
                <li
                  key={item.key}
                  className={`hw-item ${item.side}${item.key === lastKey ? ' now' : ''}${selected ? ' is-selected' : ''}`}
                  style={{ left: `${item.x}%`, '--len': `${item.len}px` } as CSSProperties}
                >
                  <div
                    className="hw-blk"
                    ref={(node) => {
                      if (node) blockRefs.current.set(item.key, node);
                      else blockRefs.current.delete(item.key);
                    }}
                    onPointerDown={editor ? (event) => startDrag(event, item.key) : undefined}
                    onPointerMove={editor ? moveDrag : undefined}
                    onPointerUp={editor ? endDrag : undefined}
                    onPointerCancel={editor ? endDrag : undefined}
                  >
                    {item.side === 'up' && image}
                    <b className="hw-year">{item.year || (editor ? '연도' : '')}</b>
                    {sites.length > 0
                      ? sites.map((site, index) => (
                          <span key={`${site}-${index}`} className="hw-site">
                            {site}
                          </span>
                        ))
                      : editor && <span className="hw-site hw-empty">현장명을 적어 주세요</span>}
                    {item.side === 'down' && image}
                  </div>
                </li>
              );
            })}
          </ol>
          <div className={`hw-end hw-now ${endSide}`} ref={endRef}>
            <b>{endYear}</b>
            {endText && <span>{endText}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
