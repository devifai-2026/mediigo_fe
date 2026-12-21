import clsx from 'clsx';
import { COLUMNS, PRIORITY, ROLE_TONE, CATEGORY } from '../../lib/tickets.js';
import { ROLE_LABEL } from '../../lib/constants.js';
import { shortDate } from '../../lib/format.js';
import { KanbanBoard } from '../ui/KanbanBoard.jsx';

/**
 * Kanban board. Admins can drag a card between columns; everyone else gets a
 * read-only view of their own tickets.
 */
export function TicketBoard({ tickets, onOpen, onMove, canTriage }) {
  return (
    <KanbanBoard
      columns={COLUMNS}
      items={tickets}
      getColumn={(t) => t.status}
      canDrag={canTriage}
      onOpen={onOpen}
      onMove={(id, status) => onMove?.(id, status)}
      cardClassName={(t) => (t.unread ? 'border-blue-300 ring-1 ring-blue-100' : '')}
      renderCard={(t) => {
        const p = PRIORITY[t.priority] ?? PRIORITY.MEDIUM;
        return (
          <>
            <div className="flex items-start justify-between gap-2">
              <span className="text-[10px] font-mono font-semibold text-slate-400">{t.ref}</span>
              <div className="flex items-center gap-1.5 shrink-0">
                {t.unread && <span className="w-2 h-2 rounded-full bg-mg-blue" title="Unread" />}
                <span className={clsx('text-[10px] font-semibold px-1.5 py-0.5 rounded-md border uppercase', p.chip)}>
                  {p.label}
                </span>
              </div>
            </div>

            <p className="text-xs font-semibold text-slate-900 mt-1.5 leading-snug">{t.title}</p>

            <div className="flex items-center gap-1.5 mt-2 flex-wrap">
              <span className={clsx('text-[10px] font-semibold px-1.5 py-0.5 rounded-md', ROLE_TONE[t.raisedByRole] ?? 'bg-slate-100 text-slate-600')}>
                {ROLE_LABEL[t.raisedByRole] ?? t.raisedByRole}
              </span>
              <span className="text-[10px] text-slate-400">{t.raisedByName}</span>
            </div>

            <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100 text-[10px] text-slate-400">
              <span>{CATEGORY[t.category] ?? t.category}</span>
              <span className="flex items-center gap-2">
                {t.commentCount > 0 && (
                  <span><i className="fa-solid fa-comment mr-0.5" />{t.commentCount}</span>
                )}
                {shortDate(t.createdAt)}
              </span>
            </div>
          </>
        );
      }}
    />
  );
}
