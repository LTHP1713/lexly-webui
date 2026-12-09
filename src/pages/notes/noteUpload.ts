/**
 * The upload plumbing shared by the note dialogs (F5c subject notes, F5d library notes): the
 * server's file errors as field text, the chosen file with its client-side check and a stoppable
 * upload with progress, and the "unsaved changes?" flag a dialog asks before closing.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/api/client';
import { hasCode } from '@/api/errors';
import { checkNoteFile } from '@/api/notes';

/** The text under the file field for a failed upload, or null when the error isn't about the file. */
export function fileProblemFrom(err: unknown): string | null {
  if (hasCode(err, 'INVALID_FILE')) {
    return `This file can't be used: ${err.message.replace(/^file:\s*/, '')}`;
  }
  if (err instanceof ApiError && err.code === 'VALIDATION_ERROR' && /^file:\s*is larger than the upload limit/.test(err.message)) {
    return 'This file is too large. Files can be at most 20 MB.';
  }
  return null;
}

/** The chosen file, its client-side check, and an upload with progress that can be stopped. */
export function useNoteUpload() {
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const controller = useRef<AbortController | null>(null);

  async function choose(chosen: File) {
    const problem = await checkNoteFile(chosen);
    setFile(problem ? null : chosen);
    setFileError(problem);
  }

  function remove() {
    setFile(null);
    setFileError(null);
  }

  /** Runs `send` with the options that report progress and abort. */
  async function run<T>(send: (options: { onProgress: (fraction: number) => void; signal: AbortSignal }) => Promise<T>) {
    const abort = new AbortController();
    controller.current = abort;
    setProgress(0);
    try {
      return await send({ onProgress: setProgress, signal: abort.signal });
    } finally {
      controller.current = null;
      setProgress(null);
    }
  }

  return { file, fileError, setFileError, choose, remove, progress, run, stop: () => controller.current?.abort() };
}

/** Tells the dialog that owns the "discard?" prompt whether the form has edits, and that it hasn't once it unmounts. */
export function useReportDirty(onDirtyChange: (dirty: boolean) => void, value: boolean) {
  useEffect(() => {
    onDirtyChange(value);
  });
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
}

/** The "dirty" flag of a dialog's form, as a ref (it changes no rendering) plus the stable setter the form calls. */
export function useDirtyFlag() {
  const dirty = useRef(false);
  const setDirty = useCallback((value: boolean) => {
    dirty.current = value;
  }, []);
  return { dirty, setDirty };
}
