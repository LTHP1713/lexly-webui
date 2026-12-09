/** Contract §11d bodies for the library-notes tests (F5d). */
import { PDF_TYPE } from '@/test/notes';

export function libraryNote(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ln1',
    category: 'Torts',
    title: 'Negligence — duty of care',
    description: 'Donoghue v Stevenson and after',
    file: { originalFilename: 'negligence.pdf', contentType: PDF_TYPE, sizeBytes: 1_048_576 },
    uploadedBy: { id: 'admin-1', fullName: 'Platform Admin' },
    createdAt: '2026-12-01T09:00:00Z',
    updatedAt: '2026-12-02T09:00:00Z',
    ...overrides,
  };
}
