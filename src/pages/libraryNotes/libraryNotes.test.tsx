/** F5d: the S_STUDENT's library notes and the SUPERADMIN's library-notes admin. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { libraryNote } from '@/test/libraryNotes';
import { DOCX_TYPE, PDF_TYPE, docxFile, notesPage, pdfFile } from '@/test/notes';
import { renderApp, signedInAs } from '@/test/renderApp';
import { API, apiError, http, HttpResponse, json, server } from '@/test/server';

const pdfNote = libraryNote();
const docxNote = libraryNote({
  id: 'ln2',
  category: 'Constitutional Law',
  title: 'Preamble — quick revision',
  description: null,
  file: { originalFilename: 'preamble.docx', contentType: DOCX_TYPE, sizeBytes: 20_000 },
});

const realCreate = URL.createObjectURL;
const realRevoke = URL.revokeObjectURL;
beforeEach(() => {
  URL.createObjectURL = () => 'blob:note';
  URL.revokeObjectURL = () => undefined;
});
afterEach(() => {
  URL.createObjectURL = realCreate;
  URL.revokeObjectURL = realRevoke;
});

describe('student library notes (F5d.1)', () => {
  function student() {
    signedInAs({ role: 'S_STUDENT' });
  }

  it('lists notes by category with View and Download, and no uploader', async () => {
    student();
    let fileRequests = 0;
    server.use(
      http.get(`${API}/library-notes/categories`, () => json(['Constitutional Law', 'Torts'])),
      http.get(`${API}/library-notes`, () => json(notesPage([pdfNote, docxNote]))),
      http.get(`${API}/library-notes/:id/file`, () => {
        fileRequests += 1;
        return new HttpResponse('bytes', {
          headers: { 'Content-Type': DOCX_TYPE, 'Content-Disposition': 'attachment; filename="preamble.docx"' },
        });
      }),
    );
    await renderApp('/library-notes');
    expect(await screen.findByRole('heading', { level: 1, name: 'Library notes' })).toBeInTheDocument();
    const word = await screen.findByRole('article', { name: docxNote.title });
    expect(within(word).getByText('Constitutional Law')).toBeInTheDocument();
    expect(within(word).getByText('Word')).toBeInTheDocument();
    expect(screen.queryByText(/Added by/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();

    const ui = userEvent.setup();
    await ui.click(within(word).getByRole('button', { name: 'Download' }));
    await waitFor(() => expect(fileRequests).toBe(1));
    const pdf = screen.getByRole('article', { name: pdfNote.title });
    await ui.click(within(pdf).getByRole('button', { name: 'View' }));
    expect(await screen.findByRole('dialog', { name: pdfNote.title })).toBeInTheDocument();
    await waitFor(() => expect(fileRequests).toBe(2));
  });

  it('filters by a category chip and a debounced search, both in the URL and sent to the server', async () => {
    student();
    const seen: URLSearchParams[] = [];
    server.use(
      http.get(`${API}/library-notes/categories`, () => json(['Constitutional Law', 'Torts'])),
      http.get(`${API}/library-notes`, ({ request }) => {
        const params = new URL(request.url).searchParams;
        seen.push(params);
        return json(notesPage(params.get('q') === 'zzz' ? [] : [pdfNote]));
      }),
    );
    const router = await renderApp('/library-notes');
    const chips = await screen.findByRole('group', { name: 'Categories' });
    expect(within(chips).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');

    const ui = userEvent.setup();
    await ui.click(await within(chips).findByRole('button', { name: 'Torts' }));
    await waitFor(() => expect(router.state.location.search).toBe('?category=Torts'));
    expect(within(chips).getByRole('button', { name: 'Torts' })).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(seen.at(-1)?.get('category')).toBe('Torts'));

    await ui.type(screen.getByLabelText('Search library notes'), 'zzz');
    await waitFor(() => expect(router.state.location.search).toBe('?category=Torts&q=zzz'));
    expect(await screen.findByText('No notes match these filters.')).toBeInTheDocument();
    expect(seen.at(-1)?.get('q')).toBe('zzz');

    await ui.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]);
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('keeps a category from the URL that is no longer in use, pressed', async () => {
    student();
    server.use(
      http.get(`${API}/library-notes/categories`, () => json(['Torts'])),
      http.get(`${API}/library-notes`, () => json(notesPage([]))),
    );
    await renderApp('/library-notes?category=Evidence');
    expect(await screen.findByText('No notes match these filters.')).toBeInTheDocument();
    const chips = screen.getByRole('group', { name: 'Categories' });
    expect(await within(chips).findByRole('button', { name: 'Evidence' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows the unfiltered empty state, and the list even when the categories fail', async () => {
    student();
    server.use(
      http.get(`${API}/library-notes/categories`, () => apiError(500, 'INTERNAL_ERROR')),
      http.get(`${API}/library-notes`, () => json(notesPage([]))),
    );
    await renderApp('/library-notes');
    expect(await screen.findByText('No library notes yet. Check back soon.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Categories' })).not.toBeInTheDocument());
  });

  it('sends other roles to their home', async () => {
    signedInAs({ role: 'C_STUDENT', loginId: '21BAL042', college: { id: 'c1', code: 'NLSIU', name: 'National Law School' } });
    server.use(http.get(`${API}/library-notes`, () => json(notesPage([pdfNote]))));
    const router = await renderApp('/library-notes');
    await waitFor(() => expect(router.state.location.pathname).toBe('/student'));
  });
});

describe('SUPERADMIN library notes (F5d.2)', () => {
  function admin() {
    signedInAs({ role: 'SUPERADMIN' });
  }

  function listing(notes: unknown[]) {
    return http.get(`${API}/superadmin/library-notes`, () => json(notesPage(notes)));
  }

  it('lists notes with who added them and every action, under the Content sub-nav', async () => {
    admin();
    server.use(listing([pdfNote, libraryNote({ id: 'ln3', title: 'Old note', uploadedBy: null })]));
    await renderApp('/admin/library-notes');
    const note = await screen.findByRole('article', { name: pdfNote.title });
    expect(within(note).getByText(/Added by Platform Admin/)).toBeInTheDocument();
    for (const name of ['View', 'Edit', 'Replace file', 'Delete']) {
      expect(within(note).getByRole('button', { name })).toBeInTheDocument();
    }
    expect(within(screen.getByRole('article', { name: 'Old note' })).getByText(/Added by a former admin/)).toBeInTheDocument();
    const subNav = screen.getByRole('navigation', { name: 'Content' });
    expect(within(subNav).getByRole('link', { name: 'Library notes' })).toHaveAttribute('aria-current', 'page');
  });

  it('checks the fields before any request, then uploads with a suggested category', async () => {
    admin();
    let sent: FormData | null = null;
    server.use(
      listing([pdfNote]),
      http.post(`${API}/superadmin/library-notes`, async ({ request }) => {
        sent = await request.formData();
        return json(libraryNote({ id: 'ln9', title: 'Nuisance' }), 201);
      }),
    );
    await renderApp('/admin/library-notes');
    const ui = userEvent.setup();
    await ui.click((await screen.findAllByRole('button', { name: 'Upload note' }))[0]);
    const dialog = await screen.findByRole('dialog', { name: 'Upload a note' });

    await ui.click(within(dialog).getByRole('button', { name: 'Upload' }));
    expect(await within(dialog).findByText('Enter a category.')).toBeInTheDocument();
    expect(within(dialog).getByText('Enter a title.')).toBeInTheDocument();
    expect(within(dialog).getByText('Choose a file.')).toBeInTheDocument();
    expect(sent).toBeNull();

    const category = within(dialog).getByLabelText(/Category/);
    expect(category).toHaveAttribute('list', 'library-note-categories');
    await waitFor(() =>
      expect(dialog.querySelector('#library-note-categories option[value="Torts"]')).not.toBeNull(),
    );
    await ui.type(category, ' Torts ');
    await ui.type(within(dialog).getByLabelText(/Title/), 'Nuisance');
    await ui.upload(dialog.querySelector<HTMLInputElement>('input[type=file]')!, pdfFile('nuisance.pdf'));
    await ui.click(within(dialog).getByRole('button', { name: 'Upload' }));

    await waitFor(() => expect(sent).not.toBeNull());
    const form = sent as unknown as FormData;
    expect(form.get('category')).toBe('Torts');
    expect(form.get('title')).toBe('Nuisance');
    expect(form.get('description')).toBeNull();
    expect((form.get('file') as File).type).toBe(PDF_TYPE);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Upload a note' })).not.toBeInTheDocument());
  });

  it('shows a server validation error on its field', async () => {
    admin();
    server.use(
      listing([]),
      http.post(`${API}/superadmin/library-notes`, () => apiError(400, 'VALIDATION_ERROR', 'category: must not be blank')),
    );
    await renderApp('/admin/library-notes');
    const ui = userEvent.setup();
    await ui.click((await screen.findAllByRole('button', { name: 'Upload note' }))[0]);
    const dialog = await screen.findByRole('dialog', { name: 'Upload a note' });
    await ui.type(within(dialog).getByLabelText(/Category/), 'Torts');
    await ui.type(within(dialog).getByLabelText(/Title/), 'Nuisance');
    await ui.upload(dialog.querySelector<HTMLInputElement>('input[type=file]')!, docxFile('nuisance.docx'));
    await ui.click(within(dialog).getByRole('button', { name: 'Upload' }));
    expect(await within(dialog).findByText('Must not be blank.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Category/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('edits the category, title and description, clearing a blank description', async () => {
    admin();
    let body: unknown = null;
    server.use(
      listing([pdfNote]),
      http.put(`${API}/superadmin/library-notes/:id`, async ({ request, params }) => {
        body = { id: params.id, ...((await request.json()) as object) };
        return json(libraryNote({ category: 'Tort law' }));
      }),
    );
    await renderApp('/admin/library-notes');
    const ui = userEvent.setup();
    const note = await screen.findByRole('article', { name: pdfNote.title });
    await ui.click(within(note).getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit note' });
    const category = within(dialog).getByLabelText(/Category/);
    await ui.clear(category);
    await ui.type(category, 'Tort law');
    await ui.clear(within(dialog).getByLabelText(/Description/));
    await ui.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(body).toEqual({ id: 'ln1', category: 'Tort law', title: pdfNote.title, description: null }),
    );
  });

  it('deletes a note after confirming, and treats a 404 as done', async () => {
    admin();
    let deleted: string | null = null;
    let listed = 0;
    server.use(
      http.get(`${API}/superadmin/library-notes`, () => {
        listed += 1;
        return json(notesPage(deleted ? [] : [pdfNote]));
      }),
      http.delete(`${API}/superadmin/library-notes/:id`, ({ params }) => {
        deleted = params.id as string;
        return apiError(404, 'NOT_FOUND');
      }),
    );
    await renderApp('/admin/library-notes');
    const ui = userEvent.setup();
    const note = await screen.findByRole('article', { name: pdfNote.title });
    const before = listed;
    await ui.click(within(note).getByRole('button', { name: 'Delete' }));
    const confirm = await screen.findByRole('dialog', { name: `Delete '${pdfNote.title}'?` });
    expect(within(confirm).getByText(/Students lose access to this file/)).toBeInTheDocument();
    await ui.click(within(confirm).getByRole('button', { name: 'Delete note' }));
    expect(await screen.findByText('No library notes yet. Upload the first one.')).toBeInTheDocument();
    expect(deleted).toBe('ln1');
    expect(listed).toBeGreaterThan(before);
  });
});
