import { getCurrentWindow } from "@tauri-apps/api/window";
import { isTauri } from "@tauri-apps/api/core";
import { showSettings } from "../features/settings/settingsDrawer";
import { readableError, showToast } from "../utils/format";
import logo from "../assets/bgaway-mark.png";

const windowControlsClasses =
  "flex items-center justify-end [margin-right:-18px] [&_button]:inline-flex [&_button]:items-center" +
  " [&_button]:justify-center [&_button]:[border:0] [&_button]:[background:transparent]" +
  " [&_button]:text-[color:var(--text-0)] [&_button]:cursor-pointer [&_button]:self-stretch" +
  " [&_button]:w-[39px] [&_button]:min-h-11 [&_button:hover]:[background:var(--bg-3)]" +
  " max-[630px]:[margin-right:-10px] max-[630px]:[&_button]:w-[31px]";

type WindowAction = "minimize" | "toggleMaximize" | "close";

function runWindowAction(action: WindowAction) {
  void getCurrentWindow()[action]().catch((error) => showToast(readableError(error), true));
}

export function TitleBar() {
  return (
    <header className={`
      titlebar relative z-10 flex items-center gap-3 [min-height:clamp(60px,8.45vh,76px)]
      [padding-inline:var(--workspace-gutter)] [background:var(--bg-0)] max-[630px]:gap-2
    `} data-tauri-drag-region="">
      <div className="titlebar-brand flex items-center gap-2 mr-auto text-[17px] font-[650] tracking-[-0.02em]" data-tauri-drag-region="">
        <img className="flex-none rounded-[4px]" src={logo} alt="" width="24" height="24" draggable="false" data-tauri-drag-region="" />
        <span data-tauri-drag-region="">bgaway</span>
      </div>
      <button className="btn titlebar-settings min-w-[100px] [background:transparent] text-[color:var(--text-0)] [outline:none] hover:text-[color:var(--text-2)]" type="button" data-settings-open="" onClick={showSettings} aria-haspopup="dialog" aria-controls="settingsDrawer">Settings</button>
      <div id="windowControls" className={(isTauri() ? "window-controls" : "window-controls hidden") + " " + windowControlsClasses}>
        <button id="minimizeWindowBtn" onClick={() => runWindowAction("minimize")} aria-label="Minimize" title="Minimize"><svg className="icon" aria-hidden="true"><use href="#icon-minimize" /></svg></button>
        <button id="maximizeWindowBtn" onClick={() => runWindowAction("toggleMaximize")} aria-label="Maximize or restore" title="Maximize or restore"><svg className="icon" aria-hidden="true"><use href="#icon-maximize" /></svg></button>
        <button className={"[&#closeWindowBtn:hover]:text-[#fff] [&#closeWindowBtn:hover]:[background:#b43e34]"} id="closeWindowBtn" onClick={() => runWindowAction("close")} aria-label="Close" title="Close"><svg className="icon" aria-hidden="true"><use href="#icon-close" /></svg></button>
      </div>
    </header>
  );
}
