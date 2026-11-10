import { useSyncExternalStore } from "react";
import { shellView } from "../features/appShell";
import { useHomeImport } from "../features/workspace/useHomeImport";

const dropzoneStageClasses =
  "[transition:border-color_140ms_ease,background-color_140ms_ease]" +
  " [.dropzone.drag-over_&]:border-[color:var(--accent)] [.dropzone.drag-over_&]:[background:var(--bg-2)]" +
  " motion-reduce:[transition:none]";

export function Home() {
  const { mode } = useSyncExternalStore(shellView.subscribe, shellView.getSnapshot);
  const { dragOver, dragEvents, browseFiles, browseMultiple, browseFolder } = useHomeImport();
  const visibility = mode === "home" ? "" : " hidden";
  const dragging = dragOver ? " drag-over" : "";
  return (
    <section
      id="dropzone"
      className={"dropzone app-page flex flex-1 min-w-0 min-h-0 [padding:0_var(--workspace-gutter)_var(--workspace-gutter)] [background:var(--home-bg)]" + visibility + dragging}
      data-page-section="home"
      aria-labelledby="homeTitle"
      {...dragEvents}
    >
      <div className={`dropzone-stage grid flex-1 min-w-0 overflow-auto place-items-center p-[24px_16px] rounded-[var(--radius-lg)] [border:1px_dashed_var(--border)] ${dropzoneStageClasses}`}>
        <div className="w-full text-center">
          <h1 id="homeTitle" className="m-0 font-medium tracking-[-0.023em] leading-[1.12] text-balance [font-size:clamp(25px,3.1vw,40px)]">Remove backgrounds</h1>
          <p className="m-0 mt-3 text-pretty text-[14.5px] [color:var(--text-2)]">Drop images or a folder to begin</p>
          <div className="flex justify-center flex-wrap gap-2.5 mt-[clamp(22px,4vh,36px)]">
            <button id="browseBtn" onClick={() => void browseFiles()} className="btn btn-primary">Browse files</button>
            <button id="browseMultipleBtn" onClick={() => void browseMultiple()} className="btn btn-ghost">Select multiple</button>
            <button id="browseFolderBtn" onClick={() => void browseFolder()} className="btn btn-ghost">Select folder</button>
          </div>
        </div>
      </div>
    </section>
  );
}
