import { useLayoutEffect } from "react";
import { initExportInspector } from "./features/inspector/exportInspector";
import { initModelPicker, initSettingsDrawer, refreshCustomModels, refreshModelDownloads } from "./features/settings/settingsDrawer";
import { initThemeManager } from "./features/settings/themeManager";
import { initBatchView } from "./features/workspace/batchView";
import { initSingleView, resetWorkspace } from "./features/workspace/singleView";
import { initTouchupBrush } from "./features/workspace/touchupBrush";

export function useStudio() {
  useLayoutEffect(() => {
    const lifetime = new AbortController();
    const { signal } = lifetime;
    initThemeManager(signal);
    initExportInspector();
    initSingleView(signal);
    initBatchView(signal);
    initTouchupBrush(signal);
    initSettingsDrawer(signal);

    resetWorkspace();
    void initModelPicker();
    void refreshCustomModels();
    void refreshModelDownloads(false);
    return () => lifetime.abort();
  }, []);
}
