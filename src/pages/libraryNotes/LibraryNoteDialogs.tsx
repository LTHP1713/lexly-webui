/**
 * The SUPERADMIN's library-note dialogs (UI spec F5d.2): upload, edit, replace the file and delete.
 * They follow F5c's note dialogs and share their upload plumbing; the difference is the free-text
 * **Category** with suggestions from the existing categories. Every successful write refreshes all
 * library-note lists and the categories. Forms render only while their dialog is open, so each
 * opening starts from empty.
 */
import { useState, type FormEvent, type ReactNode } from 'react';
import { errorMessage, hasCode } from '@/api/errors';
import {
  LIBRARY_NOTE_LIMITS,
  deleteLibraryNote,
  replaceLibraryNoteFile,
  updateLibraryNote,
  uploadLibraryNote,
  type LibraryNote,
} from '@/api/libraryNotes';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Dialog } from '@/components/Dialog';
import { Banner } from '@/components/DialogForm';
import { TextAreaField, TextField } from '@/components/Field';
import { flash } from '@/components/flash';
import { saveErrors, type FieldErrors } from '@/lib/forms';
import { formatBytes } from '@/lib/format';
import { NoteFileField, UploadButtons } from '@/pages/notes/NoteFormParts';
import { fileProblemFrom, useDirtyFlag, useNoteUpload, useReportDirty } from '@/pages/notes/noteUpload';
import { useRefreshLibraryNotes } from './libraryNoteQueries';
import ui from '@/components/ui.module.css';

const FIELDS = ['category', 'title', 'description'] as const;
type Field = (typeof FIELDS)[number];
const FIELD_IDS: Record<Field | 'file', string> = {
  category: 'library-note-category',
  title: 'library-note-title',
  description: 'library-note-description',
  file: 'library-note-file',
};
const SUGGESTIONS_ID = 'library-note-categories';
const GONE = 'This note no longer exists. The list has been refreshed.';

interface Metadata {
  category: string;
  title: string;
  description: string;
}

/** The client checks that mirror the server's `@NotBlank` / `@Size` (F5d.2). */
function checkMetadata(values: Metadata): FieldErrors {
  const found: FieldErrors = {};
  if (!values.category.trim()) found.category = 'Enter a category.';
  else if (values.category.trim().length > LIBRARY_NOTE_LIMITS.category) found.category = 'Categories can be at most 100 characters.';
  if (!values.title.trim()) found.title = 'Enter a title.';
  else if (values.title.trim().length > LIBRARY_NOTE_LIMITS.title) found.title = 'Titles can be at most 200 characters.';
  if (values.description.length > LIBRARY_NOTE_LIMITS.description) {
    found.description = 'Descriptions can be at most 2,000 characters.';
  }
  return found;
}

function focusFirst(errors: FieldErrors): boolean {
  const first = FIELDS.find((key) => errors[key]);
  if (first) document.getElementById(FIELD_IDS[first])?.focus();
  return !!first;
}

/** Category (with suggestions, a new one can be typed), Title and Description. */
function MetadataFields({
  values,
  errors,
  suggestions,
  onChange,
}: {
  values: Metadata;
  errors: FieldErrors;
  suggestions: string[];
  onChange: (field: Field, value: string) => void;
}) {
  return (
    <>
      <TextField
        id={FIELD_IDS.category}
        label="Category"
        required
        hint="Pick one in use or type a new one, e.g. Torts."
        value={values.category}
        onChange={(value) => onChange('category', value)}
        error={errors.category || undefined}
        maxLength={LIBRARY_NOTE_LIMITS.category}
        list={SUGGESTIONS_ID}
      />
      <datalist id={SUGGESTIONS_ID}>
        {suggestions.map((category) => (
          <option key={category} value={category} />
        ))}
      </datalist>
      <TextField
        id={FIELD_IDS.title}
        label="Title"
        required
        value={values.title}
        onChange={(value) => onChange('title', value)}
        error={errors.title || undefined}
        maxLength={LIBRARY_NOTE_LIMITS.title}
      />
      <TextAreaField
        id={FIELD_IDS.description}
        label="Description"
        rows={4}
        value={values.description}
        onChange={(value) => onChange('description', value)}
        error={errors.description || undefined}
        maxLength={LIBRARY_NOTE_LIMITS.description}
      />
    </>
  );
}

/** A dialog whose form asks "Discard …?" before closing with unsaved edits. */
function GuardedDialog({
  open,
  title,
  busy,
  discardTitle,
  discardText,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  busy: boolean;
  discardTitle: string;
  discardText: string;
  onClose: () => void;
  children: (props: { onDirtyChange: (dirty: boolean) => void; requestClose: () => void }) => ReactNode;
}) {
  const [confirming, setConfirming] = useState(false);
  const { dirty, setDirty } = useDirtyFlag();

  function requestClose() {
    if (dirty.current) setConfirming(true);
    else onClose();
  }

  return (
    <>
      <Dialog open={open} title={title} busy={busy} onClose={requestClose}>
        {children({ onDirtyChange: setDirty, requestClose })}
      </Dialog>
      <ConfirmDialog
        open={confirming}
        title={discardTitle}
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        destructive
        onConfirm={() => {
          setConfirming(false);
          onClose();
        }}
        onCancel={() => setConfirming(false)}
      >
        <p>{discardText}</p>
      </ConfirmDialog>
    </>
  );
}

// ---------- Upload ----------

export function UploadLibraryNoteDialog({
  open,
  suggestions,
  initialCategory,
  onClose,
}: {
  open: boolean;
  suggestions: string[];
  /** Pre-fills the category (the list's filter). */
  initialCategory: string;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <GuardedDialog
      open={open}
      title="Upload a note"
      busy={busy}
      discardTitle="Discard this note?"
      discardText="Your category, title, description and file will be lost."
      onClose={onClose}
    >
      {({ onDirtyChange, requestClose }) => (
        <UploadForm
          suggestions={suggestions}
          initialCategory={initialCategory}
          busy={busy}
          setBusy={setBusy}
          onDirtyChange={onDirtyChange}
          onCancel={requestClose}
          onUploaded={onClose}
        />
      )}
    </GuardedDialog>
  );
}

function UploadForm({
  suggestions,
  initialCategory,
  busy,
  setBusy,
  onDirtyChange,
  onCancel,
  onUploaded,
}: {
  suggestions: string[];
  initialCategory: string;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onDirtyChange: (dirty: boolean) => void;
  onCancel: () => void;
  onUploaded: () => void;
}) {
  const refresh = useRefreshLibraryNotes();
  const upload = useNoteUpload();
  const [values, setValues] = useState<Metadata>({ category: initialCategory, title: '', description: '' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [banner, setBanner] = useState<string | null>(null);

  useReportDirty(onDirtyChange, !!(values.title || values.description || upload.file || values.category !== initialCategory));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const found = checkMetadata(values);
    setErrors(found);
    setBanner(null);
    const noFile = !upload.file;
    if (noFile && !upload.fileError) upload.setFileError('Choose a file.');
    if (focusFirst(found)) return;
    if (noFile) {
      document.getElementById(FIELD_IDS.file)?.focus();
      return;
    }
    const chosen = upload.file!;
    setBusy(true);
    try {
      await upload.run((options) => uploadLibraryNote({ ...values, file: chosen }, options));
      setBusy(false);
      refresh();
      flash(`'${values.title.trim()}' added to the library.`);
      onUploaded();
    } catch (err) {
      setBusy(false);
      if (hasCode(err, 'ABORTED')) {
        setBanner('Upload stopped.');
        return;
      }
      const problem = fileProblemFrom(err);
      if (problem) {
        upload.setFileError(problem);
        document.getElementById(FIELD_IDS.file)?.focus();
        return;
      }
      const next = saveErrors(err, FIELDS);
      setErrors(next.fields);
      setBanner(next.banner);
      focusFirst(next.fields);
    }
  }

  return (
    <form className={ui.dialogForm} noValidate onSubmit={(event) => void handleSubmit(event)}>
      <MetadataFields
        values={values}
        errors={errors}
        suggestions={suggestions}
        onChange={(field, value) => {
          setValues((v) => ({ ...v, [field]: value }));
          setErrors((e) => ({ ...e, [field]: '' }));
        }}
      />
      <NoteFileField id={FIELD_IDS.file} upload={upload} disabled={busy} />
      <Banner message={banner} />
      <UploadButtons busy={busy} progress={upload.progress} submitLabel="Upload" onCancel={onCancel} onStop={upload.stop} />
    </form>
  );
}

// ---------- Edit ----------

export function EditLibraryNoteDialog({
  note,
  suggestions,
  open,
  onClose,
}: {
  note: LibraryNote;
  suggestions: string[];
  open: boolean;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <GuardedDialog
      open={open}
      title="Edit note"
      busy={busy}
      discardTitle="Discard your changes?"
      discardText="Your changes to this note will be lost."
      onClose={onClose}
    >
      {({ onDirtyChange, requestClose }) => (
        <EditForm
          note={note}
          suggestions={suggestions}
          busy={busy}
          setBusy={setBusy}
          onDirtyChange={onDirtyChange}
          onCancel={requestClose}
          onSaved={onClose}
        />
      )}
    </GuardedDialog>
  );
}

function EditForm({
  note,
  suggestions,
  busy,
  setBusy,
  onDirtyChange,
  onCancel,
  onSaved,
}: {
  note: LibraryNote;
  suggestions: string[];
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onDirtyChange: (dirty: boolean) => void;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const refresh = useRefreshLibraryNotes();
  const initial: Metadata = { category: note.category, title: note.title, description: note.description ?? '' };
  const [values, setValues] = useState<Metadata>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [banner, setBanner] = useState<string | null>(null);

  useReportDirty(onDirtyChange, FIELDS.some((key) => values[key] !== initial[key]));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const found = checkMetadata(values);
    setErrors(found);
    setBanner(null);
    if (focusFirst(found)) return;
    setBusy(true);
    try {
      await updateLibraryNote(note.id, values);
      setBusy(false);
      refresh();
      flash('Note updated.');
      onSaved();
    } catch (err) {
      setBusy(false);
      if (hasCode(err, 'NOT_FOUND')) {
        setBanner(GONE);
        refresh();
        return;
      }
      const next = saveErrors(err, FIELDS);
      setErrors(next.fields);
      setBanner(next.banner);
      focusFirst(next.fields);
    }
  }

  return (
    <form className={ui.dialogForm} noValidate onSubmit={(event) => void handleSubmit(event)}>
      <MetadataFields
        values={values}
        errors={errors}
        suggestions={suggestions}
        onChange={(field, value) => {
          setValues((v) => ({ ...v, [field]: value }));
          setErrors((e) => ({ ...e, [field]: '' }));
        }}
      />
      <Banner message={banner} />
      <div className={ui.dialogActions}>
        <button type="button" className={ui.secondaryButton} onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="submit" className={ui.primaryButton} disabled={busy}>
          {busy ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </form>
  );
}

// ---------- Replace the file ----------

export function ReplaceLibraryNoteFileDialog({ note, open, onClose }: { note: LibraryNote; open: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      title={`Replace the file of '${note.title}'`}
      description={
        <p>
          Students get the new file straight away. The current file ({note.file.originalFilename},{' '}
          {formatBytes(note.file.sizeBytes)}) is deleted.
        </p>
      }
      busy={busy}
      onClose={onClose}
    >
      <ReplaceForm note={note} busy={busy} setBusy={setBusy} onCancel={onClose} onReplaced={onClose} />
    </Dialog>
  );
}

function ReplaceForm({
  note,
  busy,
  setBusy,
  onCancel,
  onReplaced,
}: {
  note: LibraryNote;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onCancel: () => void;
  onReplaced: () => void;
}) {
  const refresh = useRefreshLibraryNotes();
  const upload = useNoteUpload();
  const [banner, setBanner] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBanner(null);
    if (!upload.file) {
      if (!upload.fileError) upload.setFileError('Choose a file.');
      document.getElementById('library-replace-file')?.focus();
      return;
    }
    const chosen = upload.file;
    setBusy(true);
    try {
      await upload.run((options) => replaceLibraryNoteFile(note.id, chosen, options));
      setBusy(false);
      refresh();
      flash('File replaced.');
      onReplaced();
    } catch (err) {
      setBusy(false);
      if (hasCode(err, 'ABORTED')) {
        setBanner('Upload stopped.');
        return;
      }
      const problem = fileProblemFrom(err);
      if (problem) {
        upload.setFileError(problem);
      } else if (hasCode(err, 'NOT_FOUND')) {
        setBanner(GONE);
        refresh();
      } else {
        setBanner(errorMessage(err));
      }
    }
  }

  return (
    <form className={ui.dialogForm} noValidate onSubmit={(event) => void handleSubmit(event)}>
      <NoteFileField id="library-replace-file" upload={upload} disabled={busy} />
      <Banner message={banner} />
      <UploadButtons busy={busy} progress={upload.progress} submitLabel="Replace file" onCancel={onCancel} onStop={upload.stop} />
    </form>
  );
}

// ---------- Delete ----------

/** A `404` means it is gone already, which is the goal. */
export function DeleteLibraryNoteDialog({ note, open, onClose }: { note: LibraryNote; open: boolean; onClose: () => void }) {
  const refresh = useRefreshLibraryNotes();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setError(null);
    onClose();
  }

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await deleteLibraryNote(note.id);
    } catch (err) {
      if (!hasCode(err, 'NOT_FOUND')) {
        setBusy(false);
        setError(errorMessage(err));
        return;
      }
    }
    setBusy(false);
    refresh();
    flash('Note deleted.');
    close();
  }

  return (
    <ConfirmDialog
      open={open}
      title={`Delete '${note.title}'?`}
      confirmLabel={busy ? 'Deleting…' : 'Delete note'}
      destructive
      busy={busy}
      onConfirm={() => void confirm()}
      onCancel={close}
    >
      <p>Students lose access to this file. This can&rsquo;t be undone.</p>
      <Banner message={error} />
    </ConfirmDialog>
  );
}
