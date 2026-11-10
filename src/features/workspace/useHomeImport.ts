import { useEffect, useRef, useState } from "react";
import type { DragEvent } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { tauriApi } from "../../services/tauriBridge";
import { readableError, showToast, SUPPORTED_EXTENSIONS } from "../../utils/format";
import { loadBatchFromPaths } from "./batchView";
import { loadImageFromPath } from "./singleView";

export function useHomeImport() {
  const [dragOver, setDragOver] = useState(false);
  const dragCounter = useRef(0);

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void getCurrentWebview().onDragDropEvent(async ({ payload }) => {
      if (disposed) return;
      setDragOver(payload.type === "over");
      if (payload.type !== "drop" || !payload.paths.length) return;
      try {
        const paths = await tauriApi.expandDroppedImages(payload.paths);
        if (disposed) return;
        if (paths.length === 0) showToast("No supported images found in the dropped folders.", true);
        else if (paths.length === 1) await loadImageFromPath(paths[0]);
        else loadBatchFromPaths(paths);
      } catch (err) {
        showToast(readableError(err), true);
      }
    }).then((cleanup) => {
      if (disposed) cleanup();
      else unlisten = cleanup;
    }).catch((err) => console.error("drag and drop setup failed:", err));
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const browseFiles = async () => {
    try {
      const selected = await open({
        multiple: false,
        filters: [{ name: "Images", extensions: SUPPORTED_EXTENSIONS }],
      });
      if (typeof selected === "string") await loadImageFromPath(selected);
    } catch (err) {
      console.error("open dialog failed:", err);
      showToast(readableError(err), true);
    }
  };

  async function browseMultiple() {
    try {
      const selected = await open({
        multiple: true,
        filters: [{ name: "Images", extensions: SUPPORTED_EXTENSIONS }],
      });
      if (Array.isArray(selected) && selected.length > 0) {
        if (selected.length === 1) await loadImageFromPath(selected[0]);
        else loadBatchFromPaths(selected);
      }
    } catch (err) {
      console.error("open dialog failed:", err);
      showToast(readableError(err), true);
    }
  }

  async function browseFolder() {
    try {
      const selected = await open({ directory: true, multiple: false });
      if (typeof selected !== "string") return;
      const paths = await tauriApi.collectFolderImages(selected);
      if (paths.length === 0) {
        showToast("No supported images found in that folder.", true);
        return;
      }
      loadBatchFromPaths(paths);
    } catch (err) {
      console.error("folder scan failed:", err);
      showToast(readableError(err), true);
    }
  }

  useEffect(() => {
    async function paste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (!item.type.startsWith("image/")) continue;
        const blob = item.getAsFile();
        if (!blob) continue;
        try {
          const bytes = await blob.arrayBuffer();
          const path = await tauriApi.storeClipboardImage(bytes);
          await loadImageFromPath(path);
        } catch (err) {
          console.error("paste failed:", err);
          showToast(readableError(err), true);
        }
        return;
      }
    }
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, []);

  const dragEvents = {
    onDragEnter(event: DragEvent<HTMLElement>) {
      event.preventDefault();
      dragCounter.current++;
      setDragOver(true);
    },
    onDragOver(event: DragEvent<HTMLElement>) { event.preventDefault(); },
    onDragLeave(event: DragEvent<HTMLElement>) {
      event.preventDefault();
      dragCounter.current = Math.max(0, dragCounter.current - 1);
      if (dragCounter.current === 0) setDragOver(false);
    },
    onDrop(event: DragEvent<HTMLElement>) {
      event.preventDefault();
      dragCounter.current = 0;
      setDragOver(false);
    },
  };

  return { dragOver, dragEvents, browseFiles, browseMultiple, browseFolder };
}
