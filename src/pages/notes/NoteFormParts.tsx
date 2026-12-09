/** The file field and the upload buttons shared by the note dialogs (F5c, F5d). */
import { NOTE_ACCEPT } from '@/api/notes';
import { FileDropzone } from '@/components/FileDropzone';
import type { useNoteUpload } from './noteUpload';
import notes from './notes.module.css';
import ui from '@/components/ui.module.css';

export function NoteFileField({ id, upload, disabled }: { id: string; upload: ReturnType<typeof useNoteUpload>; disabled: boolean }) {
  return (
    <FileDropzone
      id={id}
      label="File"
      prompt="Choose a file or drop it here"
      hint="PDF, Word (.docx) or PowerPoint (.pptx), up to 20 MB."
      accept={NOTE_ACCEPT}
      file={upload.file}
      error={upload.fileError}
      disabled={disabled}
      onFile={(chosen) => void upload.choose(chosen)}
      onRemove={upload.remove}
    />
  );
}

/** The progress bar and the buttons: while uploading, Cancel becomes **Stop upload**. */
export function UploadButtons({
  busy,
  progress,
  submitLabel,
  onCancel,
  onStop,
}: {
  busy: boolean;
  progress: number | null;
  submitLabel: string;
  onCancel: () => void;
  onStop: () => void;
}) {
  const percent = Math.round((progress ?? 0) * 100);
  return (
    <>
      {busy && (
        <div className={notes.progressRow}>
          <progress className={notes.progress} max={100} value={percent} aria-label="Upload progress" />
        </div>
      )}
      <div className={ui.dialogActions}>
        <button type="button" className={ui.secondaryButton} onClick={busy ? onStop : onCancel}>
          {busy ? 'Stop upload' : 'Cancel'}
        </button>
        <button type="submit" className={ui.primaryButton} disabled={busy}>
          {busy ? `Uploading… ${percent}%` : submitLabel}
        </button>
      </div>
    </>
  );
}
