import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { addedBy, listAdminCategorySuggestions, listAdminLibraryNotes, type LibraryNote } from '@/api/libraryNotes';
import { EmptyState } from '@/components/QueryStates';
import { RowMenu } from '@/components/RowMenu';
import { ContentSubNav } from '@/components/SubNav';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { TABLE_QUERY, useMediaQuery } from '@/hooks/useMediaQuery';
import { queryKeys } from '@/lib/queryClient';
import { pageFromParam } from '@/lib/urlParams';
import { NoteCardFrame } from '@/pages/notes/NoteCard';
import { NoteResults } from '@/pages/notes/NoteList';
import { useOpenNote } from '@/pages/notes/useOpenNote';
import { CategoryTag } from './CategoryChips';
import {
  DeleteLibraryNoteDialog,
  EditLibraryNoteDialog,
  ReplaceLibraryNoteFileDialog,
  UploadLibraryNoteDialog,
} from './LibraryNoteDialogs';
import { useRefreshLibraryNotes } from './libraryNoteQueries';
import ui from '@/components/ui.module.css';

const SEARCH_MAX = 100;

type NoteAction = 'edit' | 'replace' | 'delete';

/**
 * `/admin/library-notes` (UI spec F5d.2): the SUPERADMIN adds study notes to the library and keeps
 * them current. Filters (category, search) and the page are in the URL.
 */
export function AdminLibraryNotesPage() {
  const [params, setParams] = useSearchParams();
  const category = params.get('category') ?? '';
  const q = (params.get('q') ?? '').slice(0, SEARCH_MAX);
  const page = pageFromParam(params.get('page'));
  const wide = useMediaQuery(TABLE_QUERY);
  const [uploading, setUploading] = useState(false);
  const [active, setActive] = useState<{ note: LibraryNote; action: NoteAction } | null>(null);
  const [search, setSearch] = useState(q);
  const searchTimer = useRef<number | undefined>(undefined);

  // Back/Forward (or Clear filters) change `q`: show it in the box (adjusting state during render).
  const [shownQ, setShownQ] = useState(q);
  if (q !== shownQ) {
    setShownQ(q);
    if (search.trim() !== q) setSearch(q);
  }
  useEffect(() => () => window.clearTimeout(searchTimer.current), []);

  function update(next: { category?: string; q?: string; page?: number }) {
    setParams(
      (current) => {
        const copy = new URLSearchParams(current);
        for (const key of ['category', 'q'] as const) {
          if (next[key] === undefined) continue;
          if (next[key]) copy.set(key, next[key]);
          else copy.delete(key);
        }
        if (next.page && next.page > 0) copy.set('page', String(next.page + 1));
        else copy.delete('page');
        return copy;
      },
      next.q !== undefined && next.category === undefined ? { replace: true } : undefined,
    );
  }

  function changeSearch(value: string) {
    setSearch(value);
    window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => update({ q: value.trim() }), 300);
  }

  function clearFilters() {
    window.clearTimeout(searchTimer.current);
    setSearch('');
    setParams({});
  }

  const suggestions = useCachedQuery(queryKeys.libraryNotes.adminCategories, (signal) => listAdminCategorySuggestions(signal));
  const results = useCachedQuery(queryKeys.libraryNotes.admin({ category, q, page }), (signal) =>
    listAdminLibraryNotes({ category: category || undefined, q: q || undefined, page }, signal),
  );
  const categoryList = suggestions.status === 'success' ? suggestions.data : [];
  const filtered = !!category || !!q;
  const clear = (
    <button type="button" className={ui.secondaryButton} onClick={clearFilters}>
      Clear filters
    </button>
  );
  const uploadButton = (
    <button type="button" className={ui.primaryButton} onClick={() => setUploading(true)}>
      Upload note
    </button>
  );

  return (
    <>
      <div className={ui.pageHeader}>
        <div>
          <p className={ui.eyebrow}>Admin</p>
          <h1 className={ui.title}>Library notes</h1>
          <p className={ui.hint}>Notes every student with a personal account can open, free.</p>
        </div>
        {uploadButton}
      </div>
      <ContentSubNav />

      <div className={ui.filterBar} role="search" aria-label="Filter library notes">
        <div className={ui.field}>
          <label htmlFor="library-notes-category" className={ui.label}>
            Category
          </label>
          <select
            id="library-notes-category"
            className={ui.input}
            value={category}
            onChange={(event) => update({ category: event.target.value, q })}
          >
            <option value="">All categories</option>
            {category && !categoryList.some((c) => c.toLowerCase() === category.toLowerCase()) && (
              <option value={category}>{category}</option>
            )}
            {categoryList.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className={`${ui.field} ${ui.fieldGrow}`}>
          <label htmlFor="library-notes-search" className={ui.label}>
            Search library notes
          </label>
          <input
            id="library-notes-search"
            type="search"
            className={ui.input}
            placeholder="Search titles and descriptions"
            maxLength={SEARCH_MAX}
            value={search}
            onChange={(event) => changeSearch(event.target.value)}
            autoComplete="off"
          />
        </div>
        {filtered && clear}
      </div>

      <NoteResults
        results={results}
        page={page}
        onPage={(next) => update({ category, q, page: next })}
        empty={
          filtered ? (
            <EmptyState actions={clear}>No notes match these filters.</EmptyState>
          ) : (
            <EmptyState actions={uploadButton}>No library notes yet. Upload the first one.</EmptyState>
          )
        }
      >
        {(notes) => (
          <ul className={ui.cardList} aria-label="Library notes">
            {notes.map((note) => (
              <li key={note.id}>
                <AdminLibraryNote note={note} compact={!wide} onAction={(action) => setActive({ note, action })} />
              </li>
            ))}
          </ul>
        )}
      </NoteResults>

      <UploadLibraryNoteDialog
        open={uploading}
        suggestions={categoryList}
        initialCategory={category}
        onClose={() => setUploading(false)}
      />
      {active && (
        <>
          <EditLibraryNoteDialog
            note={active.note}
            suggestions={categoryList}
            open={active.action === 'edit'}
            onClose={() => setActive(null)}
          />
          <ReplaceLibraryNoteFileDialog note={active.note} open={active.action === 'replace'} onClose={() => setActive(null)} />
          <DeleteLibraryNoteDialog note={active.note} open={active.action === 'delete'} onClose={() => setActive(null)} />
        </>
      )}
    </>
  );
}

function AdminLibraryNote({
  note,
  compact,
  onAction,
}: {
  note: LibraryNote;
  compact: boolean;
  onAction: (action: NoteAction) => void;
}) {
  const refresh = useRefreshLibraryNotes();
  const open = useOpenNote(note, 'adminLibrary', refresh);
  return (
    <NoteCardFrame
      note={note}
      tags={<CategoryTag category={note.category} />}
      byline={addedBy(note)}
      actions={
        <>
          {open.button}
          {compact ? (
            <RowMenu
              label={`More actions for ${note.title}`}
              items={[
                { label: 'Edit', onSelect: () => onAction('edit') },
                { label: 'Replace file', onSelect: () => onAction('replace') },
                { label: 'Delete', onSelect: () => onAction('delete'), danger: true },
              ]}
            />
          ) : (
            <>
              <button type="button" className={ui.secondaryButton} onClick={() => onAction('edit')}>
                Edit
              </button>
              <button type="button" className={ui.secondaryButton} onClick={() => onAction('replace')}>
                Replace file
              </button>
              <button type="button" className={ui.dangerButton} onClick={() => onAction('delete')}>
                Delete
              </button>
            </>
          )}
        </>
      }
    >
      {open.error}
    </NoteCardFrame>
  );
}
