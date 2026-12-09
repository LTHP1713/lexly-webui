/**
 * Library notes (contract §11d, UI spec F5d). The SUPERADMIN uploads PDF, DOCX or PPTX study notes
 * grouped by a free-text category; every S_STUDENT lists, filters and opens them. They are free
 * (owner, 2026-12-09): the API never answers `402` here. Every response is `no-store`. File rules
 * and limits are those of subject notes (`api/notes.ts`).
 */
import { apiClient, type UploadOptions } from '@/api/client';
import type { Page } from '@/api/content';
import { listParams, NOTES_PAGE_SIZE, toNoteBase, withNoteType, type NoteBase, type NoteBaseDto } from '@/api/notes';

export interface LibraryNote extends NoteBase {
  category: string;
}

/** Mirrors the backend's `@Size` limits (`LibraryNoteMetadataRequest`). */
export const LIBRARY_NOTE_LIMITS = { category: 100, title: 200, description: 2000 } as const;

interface LibraryNoteDto extends NoteBaseDto {
  category?: string | null;
}

export function toLibraryNote(dto: LibraryNoteDto): LibraryNote {
  return { ...toNoteBase(dto), category: dto.category?.trim() ?? '' };
}

async function toLibraryNotePage(promise: Promise<Page<LibraryNoteDto>>): Promise<Page<LibraryNote>> {
  const page = await promise;
  return { ...page, content: (page.content ?? []).map(toLibraryNote) };
}

export interface LibraryNotesQuery {
  /** Matched exactly by the server, ignoring case. */
  category?: string;
  q?: string;
  /** 0-based. */
  page: number;
}

/** "Added by Platform Admin" / "Added by a former admin" (SUPERADMIN only; students aren't shown who added a note). */
export function addedBy(note: LibraryNote): string {
  return note.uploadedBy ? `Added by ${note.uploadedBy.fullName ?? 'an admin'}` : 'Added by a former admin';
}

const filePath = (area: 'library-notes' | 'superadmin/library-notes', id: string) => `/${area}/${encodeURIComponent(id)}/file`;

// ---------- S_STUDENT (§11d.2) ----------

/** Newest first. */
export function listLibraryNotes(query: LibraryNotesQuery, signal?: AbortSignal) {
  const params = listParams({ category: query.category, q: query.q, page: query.page, size: NOTES_PAGE_SIZE });
  return toLibraryNotePage(apiClient.get<Page<LibraryNoteDto>>(`/library-notes?${params}`, { signal }));
}

/** The categories in use, A–Z as the server sends them; blanks dropped. */
export async function listLibraryCategories(signal?: AbortSignal): Promise<string[]> {
  const categories = await apiClient.get<(string | null)[] | null>('/library-notes/categories', { signal });
  return (categories ?? []).map((c) => c?.trim() ?? '').filter(Boolean);
}

export const libraryNoteFilePath = (id: string) => filePath('library-notes', id);

export function downloadLibraryNote(id: string) {
  return apiClient.download(libraryNoteFilePath(id));
}

// ---------- SUPERADMIN (§11d.1) ----------

export function listAdminLibraryNotes(query: LibraryNotesQuery & { size?: number }, signal?: AbortSignal) {
  const params = listParams({
    category: query.category,
    q: query.q,
    page: query.page,
    size: query.size ?? NOTES_PAGE_SIZE,
  });
  return toLibraryNotePage(apiClient.get<Page<LibraryNoteDto>>(`/superadmin/library-notes?${params}`, { signal }));
}

/** The largest page the server allows (`@Max(100)`): the category suggestions come from the newest 100 notes. */
export const CATEGORY_SAMPLE_SIZE = 100;

/**
 * Category suggestions for the SUPERADMIN (UI spec F5d.2). There's no categories endpoint for
 * this role, so they are the distinct categories of the newest 100 notes, A–Z, ignoring case.
 */
export async function listAdminCategorySuggestions(signal?: AbortSignal): Promise<string[]> {
  const page = await listAdminLibraryNotes({ page: 0, size: CATEGORY_SAMPLE_SIZE }, signal);
  const byKey = new Map<string, string>();
  for (const note of page.content) {
    if (note.category && !byKey.has(note.category.toLowerCase())) byKey.set(note.category.toLowerCase(), note.category);
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
}

export interface LibraryNoteUpload {
  category: string;
  title: string;
  description: string;
  file: File;
}

export async function uploadLibraryNote(upload: LibraryNoteUpload, options: UploadOptions = {}): Promise<LibraryNote> {
  const form = new FormData();
  form.append('file', withNoteType(upload.file));
  form.append('category', upload.category.trim());
  form.append('title', upload.title.trim());
  if (upload.description.trim()) form.append('description', upload.description);
  return toLibraryNote(await apiClient.upload<LibraryNoteDto>('/superadmin/library-notes', form, options));
}

/** A blank description clears it. */
export async function updateLibraryNote(
  id: string,
  body: { category: string; title: string; description: string },
): Promise<LibraryNote> {
  return toLibraryNote(
    await apiClient.put<LibraryNoteDto>(`/superadmin/library-notes/${encodeURIComponent(id)}`, {
      category: body.category.trim(),
      title: body.title.trim(),
      description: body.description.trim() ? body.description : null,
    }),
  );
}

export async function replaceLibraryNoteFile(id: string, file: File, options: UploadOptions = {}): Promise<LibraryNote> {
  const form = new FormData();
  form.append('file', withNoteType(file));
  return toLibraryNote(
    await apiClient.upload<LibraryNoteDto>(`/superadmin/library-notes/${encodeURIComponent(id)}/file`, form, {
      ...options,
      method: 'PUT',
    }),
  );
}

export function deleteLibraryNote(id: string) {
  return apiClient.delete<void>(`/superadmin/library-notes/${encodeURIComponent(id)}`);
}

export const adminLibraryNoteFilePath = (id: string) => filePath('superadmin/library-notes', id);

export function downloadAdminLibraryNote(id: string) {
  return apiClient.download(adminLibraryNoteFilePath(id));
}
