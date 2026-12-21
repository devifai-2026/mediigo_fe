import { useState } from 'react';
import clsx from 'clsx';

/**
 * Jira-style board: columns of cards, dragged between columns and, when
 * `reorder` is on, within one. Native HTML5 drag and drop: no library, and a
 * card stays a button, so keyboard users open it and move it from the detail.
 *
 * columns:  [{ key, label, accent: 'border-t-…', chip: 'bg-… text-…' }]
 * onMove:   (id, columnKey, beforeId | null) => void
 */
export function KanbanBoard({
  columns, items, getId = (i) => i.id, getColumn, renderCard, cardClassName, onOpen, onMove,
  canDrag = true, reorder = false, gridClassName = 'grid grid-cols-1 lg:grid-cols-3 gap-4', emptyText = 'Nothing here.',
  columnFooter,
}) {
  const [over, setOver] = useState(null); // { col, before }
  const [dragging, setDragging] = useState(null);

  const end = () => { setOver(null); setDragging(null); };

  const drop = (col, before) => (e) => {
    e.preventDefault();
    e.stopPropagation();
    const id = e.dataTransfer.getData('text/plain');
    end();
    if (id && id !== before) onMove?.(id, col, before ?? null);
  };

  return (
    <div className={gridClassName}>
      {columns.map((col) => {
        const list = items.filter((i) => getColumn(i) === col.key);
        return (
          <div
            key={col.key}
            onDragOver={canDrag ? (e) => { e.preventDefault(); if (over?.col !== col.key || over?.before) setOver({ col: col.key, before: null }); } : undefined}
            onDragLeave={canDrag ? (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null); } : undefined}
            onDrop={canDrag ? drop(col.key, null) : undefined}
            className={clsx(
              'bg-slate-50 rounded-xl border border-slate-200 border-t-4 p-3 min-h-[240px] flex flex-col transition-colors',
              col.accent,
              over?.col === col.key && 'bg-blue-50/60 border-blue-200',
            )}
          >
            <div className="flex items-center justify-between px-1 pb-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">{col.label}</h3>
              <span className={clsx('text-[10px] font-semibold px-2 py-0.5 rounded-full', col.chip)}>{col.count ?? list.length}</span>
            </div>

            <div className="space-y-2 flex-1">
              {list.length === 0 ? (
                <p className="text-[11px] text-slate-400 italic px-1 py-6 text-center">{emptyText}</p>
              ) : list.map((item) => {
                const id = String(getId(item));
                const isBefore = reorder && over?.col === col.key && over?.before === id && dragging !== id;
                return (
                  <div key={id}>
                    {isBefore && <div className="h-1 mb-2 rounded-full bg-mg-blue/60" />}
                    <button
                      type="button"
                      draggable={canDrag}
                      onDragStart={(e) => { e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move'; setDragging(id); }}
                      onDragEnd={end}
                      onDragOver={reorder && canDrag ? (e) => { e.preventDefault(); e.stopPropagation(); if (over?.before !== id) setOver({ col: col.key, before: id }); } : undefined}
                      onDrop={reorder && canDrag ? drop(col.key, id) : undefined}
                      onClick={() => onOpen?.(item)}
                      className={clsx(
                        'w-full text-left bg-white rounded-lg border border-slate-200 p-3 shadow-sm hover:shadow-md transition',
                        canDrag && 'cursor-grab active:cursor-grabbing',
                        dragging === id && 'opacity-40',
                        cardClassName?.(item),
                      )}
                    >
                      {renderCard(item)}
                    </button>
                  </div>
                );
              })}
              {reorder && over?.col === col.key && over?.before == null && dragging && <div className="h-1 rounded-full bg-mg-blue/60" />}
            </div>
            {columnFooter?.(col, list)}
          </div>
        );
      })}
    </div>
  );
}
