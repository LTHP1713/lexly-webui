import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { listLibraryCategories, listLibraryNotes, type LibraryNote } from '@/api/libraryNotes';
import { EmptyState } from '@/components/QueryStates';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { queryKeys } from '@/lib/queryClient';
import { pageFromParam } from '@/lib/urlParams';
import { NoteCardFrame } from '@/pages/notes/NoteCard';
import { NoteResults } from '@/pages/notes/NoteList';
import { useOpenNote } from '@/pages/notes/useOpenNote';
import { CategoryChips, CategoryTag } from './CategoryChips';
import { useRefreshLibraryNotes } from './libraryNoteQueries';
import ui from '@/components/ui.module.css';

const SEARCH_MAX = 100;

/**
 * `/library-notes` (UI spec F5d.1): study notes from the Lexly library for S_STUDENTs, free. A
 * category chip and a search on title and description filter them; both and the page are in the URL.
 */
export function LibraryNotesPage() {
  const [params, setParams] = useSearchParams();
  const category = params.get('category') ?? '';
  const q = (params.get('q') ?? '').slice(0, SEARCH_MAX);
  const page = pageFromParam(params.get('page'));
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
    // Functional, so the debounced search never writes over a category chosen meanwhile.
    setParams(
      (current) => {
        const copy = new URLSearchParams(current);
        for (const key of ['category', 'q'] as const) {
          if (next[key] === undefined) continue;
          if (next[key]) copy.set(key, next[key]);
          else copy.delete(key);
        }
        // Any filter change returns to the first page; only a page change sets it.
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

  const categories = useCachedQuery(queryKeys.libraryNotes.categories, (signal) => listLibraryCategories(signal));
  const results = useCachedQuery(queryKeys.libraryNotes.student({ category, q, page }), (signal) =>
    listLibraryNotes({ category: category || undefined, q: q || undefined, page }, signal),
  );
  const filtered = !!category || !!q;
  const clear = (
    <button type="button" className={ui.secondaryButton} onClick={clearFilters}>
      Clear filters
    </button>
  );

  return (
    <>
      <p className={ui.eyebrow}>Library</p>
      <h1 className={ui.title}>Library notes</h1>
      <p className={ui.hint}>Study notes from the Lexly team, grouped by topic.</p>

      <div role="search" aria-label="Filter library notes">
        {/* Hidden when the categories fail: the list still works, and a category in the URL still filters. */}
        {categories.status !== 'error' && (
          <CategoryChips
            categories={categories.status === 'success' ? categories.data : []}
            value={category}
            onChange={(value) => update({ category: value, q })}
          />
        )}
        <div className={ui.filterBar}>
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
      </div>

      <NoteResults
        results={results}
        page={page}
        onPage={(next) => update({ category, q, page: next })}
        empty={
          filtered ? (
            <EmptyState actions={clear}>No notes match these filters.</EmptyState>
          ) : (
            <EmptyState>No library notes yet. Check back soon.</EmptyState>
          )
        }
      >
        {(notes) => (
          <ul className={ui.cardList} aria-label="Library notes">
            {notes.map((note) => (
              <li key={note.id}>
                <StudentLibraryNote note={note} />
              </li>
            ))}
          </ul>
        )}
      </NoteResults>
    </>
  );
}

function StudentLibraryNote({ note }: { note: LibraryNote }) {
  const refresh = useRefreshLibraryNotes();
  const open = useOpenNote(note, 'library', refresh);
  // Who added a note isn't useful to a student, so the facts line is size and date only (F5d).
  return (
    <NoteCardFrame note={note} tags={<CategoryTag category={note.category} />} byline={null} actions={open.button}>
      {open.error}
    </NoteCardFrame>
  );
}
