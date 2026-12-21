"use client";

import { useEffect, useRef } from "react";
import { consumeHandoffFiles, peekHandoffFiles } from "@/lib/fileHandoff";

/**
 * Consumes files staged from the Universal Dropzone exactly once on mount.
 * Defers draining the queue via a 0ms timeout so React 19 Strict Mode's
 * synchronous mount1 -> cleanup1 -> mount2 cycle cancels mount1 BEFORE
 * `consumeHandoffFiles()` empties the queue, ensuring mount2 receives the
 * staged files cleanly without duplicates or aborted async loads.
 */
export function useHandoffFiles(onFiles: (files: File[]) => void): void {
  const onFilesRef = useRef(onFiles);

  useEffect(() => {
    onFilesRef.current = onFiles;
  });

  useEffect(() => {
    if (peekHandoffFiles().length === 0) return;
    const timer = window.setTimeout(() => {
      const files = consumeHandoffFiles();
      if (files.length > 0) {
        onFilesRef.current(files);
      }
    }, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, []);
}
