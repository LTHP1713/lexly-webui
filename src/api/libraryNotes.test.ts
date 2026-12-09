import { describe, expect, it } from 'vitest';
import { addedBy, listAdminCategorySuggestions, listLibraryCategories, toLibraryNote } from '@/api/libraryNotes';
import { libraryNote } from '@/test/libraryNotes';
import { notesPage } from '@/test/notes';
import { API, http, json, server } from '@/test/server';

describe('toLibraryNote', () => {
  it('keeps the category and normalises blanks like a subject note', () => {
    const note = toLibraryNote({ ...libraryNote({ category: ' Torts ', description: '  ', uploadedBy: null }), file: null });
    expect(note.category).toBe('Torts');
    expect(note.description).toBeNull();
    expect(note.file).toEqual({ originalFilename: 'note', contentType: '', sizeBytes: 0 });
    expect(addedBy(note)).toBe('Added by a former admin');
    expect(addedBy(toLibraryNote(libraryNote()))).toBe('Added by Platform Admin');
  });
});

describe('categories', () => {
  it('drops blank categories from the student list', async () => {
    server.use(http.get(`${API}/library-notes/categories`, () => json(['Constitutional Law', ' ', null, 'Torts'])));
    expect(await listLibraryCategories()).toEqual(['Constitutional Law', 'Torts']);
  });

  it('suggests the SUPERADMIN the distinct categories of the newest 100 notes, A–Z, ignoring case', async () => {
    let size: string | null = null;
    server.use(
      http.get(`${API}/superadmin/library-notes`, ({ request }) => {
        size = new URL(request.url).searchParams.get('size');
        return json(
          notesPage([
            libraryNote({ id: 'a', category: 'Torts' }),
            libraryNote({ id: 'b', category: 'constitutional law' }),
            libraryNote({ id: 'c', category: 'TORTS' }),
            libraryNote({ id: 'd', category: 'Contracts' }),
          ]),
        );
      }),
    );
    expect(await listAdminCategorySuggestions()).toEqual(['constitutional law', 'Contracts', 'Torts']);
    expect(size).toBe('100');
  });
});
