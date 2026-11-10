import { useRef, useState, useSyncExternalStore } from "react";
import { fileNameOf } from "../utils/format";
import { toastDialog } from "../state/toast";
import { Dropdown } from "../features/settings/dropdown";
import {
  addCustomModel, appVersionView, architectureDropdown, checkForUpdates, chooseCustomModel, closeSettings,
  CustomModelList, customModelForm, gpuView, ModelDownloads, openUpdatePage, selectGpu, updatesView,
} from "../features/settings/settingsDrawer";
import {
  chooseThemeImage, deleteTheme, pictureFitDropdown, removeThemeImage, resetTheme, saveTheme,
  setThemeChoice, setThemeColor, setThemeSlider, themeChoiceView, themeDropdown, themeEditorView, themeNameView,
} from "../features/settings/themeManager";
import { setDialogAutofocus } from "./dialogFocus";

const settingsDrawerClasses =
  "fixed [inset:0_0_0_auto] [width:var(--settings-width,440px)] h-full" +
  " [max-width:min(720px,calc(100%_-_24px))] max-h-none m-0 p-0 overflow-hidden" +
  " [border:1px_solid_var(--border)] rounded-[var(--radius-lg)] [background:var(--bg-0)]" +
  " text-[color:var(--text-0)] [-webkit-font-smoothing:antialiased] [box-shadow:var(--shadow-lg)]" +
  " [&[open]]:flex [&[open]]:flex-col [&::backdrop]:[background:rgb(0_0_0_/_42%)] max-[419px]:max-w-full";

const settingsResizeClasses =
  "absolute z-[1] [inset:0_auto_0_0] w-3 grid items-center [cursor:ew-resize] [touch-action:none]" +
  " [&::before]:[content:''] [&::before]:w-[3px] [&::before]:h-8 [&::before]:[margin-left:3px]" +
  " [&::before]:rounded-[999px] [&::before]:[background:transparent]" +
  " [&:hover::before]:[background:var(--accent)] [&:focus-visible::before]:[background:var(--accent)]" +
  " [&:focus-visible]:[outline:none] max-[419px]:[display:none]";

const settingsHeadingClasses =
  "flex items-center justify-between gap-3 [padding:24px_28px_12px] [&_h1]:m-0 [&_h1]:text-[24px]" +
  " [&_h1]:font-[550] [&_h1]:tracking-[-0.02em] [&_h1]:leading-[1.2] [&_.btn]:flex-none" +
  " max-[420px]:[padding:14px_16px_8px]";

const settingsRowBase = "grid gap-3 min-h-[65px] [.settings-row_+_&]:[border-top:1px_solid_var(--rule)]";
const settingsRowClasses = settingsRowBase + " [grid-template-columns:minmax(0,1fr)_auto] items-center [padding:9px_0]";

const settingsDescriptionClasses = "[&_h2]:m-0 [&_h2]:text-[15px] [&_h2]:font-medium [.settings-models_&_h2]:font-semibold";

const settingsControlsClasses =
  "grid min-w-0 gap-2.5 [&_.theme-toggle]:min-w-[174px] [&_.theme-option]:flex [&_.theme-option]:min-h-9" +
  " [&_.theme-option]:items-center [&_.theme-option]:justify-center [&_.theme-option]:[padding-inline:12px]" +
  " max-[420px]:[&_.theme-option]:[padding-inline:8px]";

const themeToggleClasses =
  "[&#themeToggle_.theme-option.active]:[background:var(--accent)]" +
  " [&#themeToggle_.theme-option.active]:text-[color:var(--on-accent)] [&#themeToggle]:w-[220px]" +
  " max-[420px]:[&#themeToggle]:w-auto";

const themeSelectClasses =
  "[&_#themeSelectOptions]:[font:400_14px/1.45_var(--font-sans)]" +
  " [&_#themeSelectOptions]:[inset:calc(100%_+_6px)_0_auto_auto]" +
  " [&_#themeSelectOptions]:[width:min(250px,calc(100vw_-_64px))]" +
  " [&_#themeSelectOptions]:[max-height:min(340px,52vh)] [&_#themeSelectOptions]:p-1.5" +
  " [&_#themeSelectOptions]:[overscroll-behavior:contain] [&_#themeSelectOptions_button]:font-medium" +
  " [&_#themeSelectOptions_button]:relative [&_#themeSelectOptions_button]:min-h-9" +
  " [&_#themeSelectOptions_button]:[padding:7px_32px_7px_10px]" +
  " [&_#themeSelectOptions_button]:rounded-[var(--radius-sm)]" +
  " [&_#themeSelectOptions_button[aria-selected='true']::after]:[content:'']" +
  " [&_#themeSelectOptions_button[aria-selected='true']::after]:absolute" +
  " [&_#themeSelectOptions_button[aria-selected='true']::after]:[top:50%]" +
  " [&_#themeSelectOptions_button[aria-selected='true']::after]:right-3" +
  " [&_#themeSelectOptions_button[aria-selected='true']::after]:w-2" +
  " [&_#themeSelectOptions_button[aria-selected='true']::after]:h-1" +
  " [&_#themeSelectOptions_button[aria-selected='true']::after]:[border-style:solid] [&_#themeSelectOptions_button[aria-selected='true']::after]:[border-color:currentColor]" +
  " [&_#themeSelectOptions_button[aria-selected='true']::after]:[border-width:0_0_2px_2px]" +
  " [&_#themeSelectOptions_button[aria-selected='true']::after]:[transform:translateY(-65%)_rotate(-45deg)]" +
  " [&_#themeSelectOptions_.dropdown-group-heading]:[margin-top:5px]" +
  " [&_#themeSelectOptions_.dropdown-group-heading]:[padding-top:9px]" +
  " [&_#themeSelectOptions_.dropdown-group-heading]:[border-top:1px_solid_var(--rule)]" +
  " [&_#themeSelectOptions_.dropdown-group-heading]:text-[color:var(--text-1)]" +
  " [&_#themeSelectOptions_.dropdown-group-heading]:[font:inherit]";

const themeEditorClasses =
  "[font:400_14px/1.45_var(--font-sans)] grid gap-4 [padding-block:4px_10px]" +
  " [&_.bg-image-name]:text-[color:var(--text-1)] [&_.bg-image-name]:[font:inherit]" +
  " [.settings-row_>_&]:[grid-column:1_/_-1]";

const themeEditorSectionClasses =
  "grid min-w-0 gap-2.5 [.theme-editor-section_+_&]:[padding-top:16px]" +
  " [.theme-editor-section_+_&]:[border-top:1px_solid_var(--rule)] [&_h3]:m-0 [&_h3]:[font-family:inherit] [&_h3]:[font-size:inherit] [&_h3]:[line-height:inherit]" +
  " [&_h3]:font-medium";

const themeColorRowClasses =
  "flex items-center justify-between gap-1.5 min-w-0 [padding:6px_8px] rounded-[var(--radius-sm)]" +
  " [background:var(--bg-2)] text-[color:var(--text-1)]";

const themeEditorActionsClasses =
  "grid [grid-template-columns:repeat(2,minmax(0,1fr))] gap-2 [&_.btn]:min-w-0" +
  " [&_.btn]:[padding-inline:6px]";

const themeEditorFieldClasses = "grid min-w-0 gap-[5px] text-[color:var(--text-1)]";

const modelFieldClasses =
  "grid min-w-0 gap-1.5 text-[color:var(--text-2)] text-[13px] font-medium [&_input]:bg-transparent" +
  " [&_.dropdown-trigger]:bg-transparent";

const addModelSizeClasses =
  "[&#addModelSize]:[appearance:textfield]" +
  " [&#addModelSize::-webkit-inner-spin-button]:[-webkit-appearance:none]" +
  " [&#addModelSize::-webkit-inner-spin-button]:m-0" +
  " [&#addModelSize::-webkit-outer-spin-button]:[-webkit-appearance:none]" +
  " [&#addModelSize::-webkit-outer-spin-button]:m-0";

export function SettingsDrawer() {
  const themeChoice = useSyncExternalStore(themeChoiceView.subscribe, themeChoiceView.getSnapshot);
  const { theme, canDelete } = useSyncExternalStore(themeEditorView.subscribe, themeEditorView.getSnapshot);
  const name = useSyncExternalStore(themeNameView.subscribe, themeNameView.getSnapshot);
  const [editingTheme, setEditingTheme] = useState(false);
  const themeEditButton = useRef<HTMLButtonElement>(null);
  const gpuMode = useSyncExternalStore(gpuView.subscribe, gpuView.getSnapshot);
  const updates = useSyncExternalStore(updatesView.subscribe, updatesView.getSnapshot);
  const version = useSyncExternalStore(appVersionView.subscribe, appVersionView.getSnapshot);
  const modelForm = useSyncExternalStore(customModelForm.subscribe, customModelForm.getSnapshot);

  return (
    <dialog
      id="settingsDrawer"
      className={`settings-drawer ${settingsDrawerClasses}`}
      aria-labelledby="settingsTitle"
      onClick={(event) => { if (event.target === event.currentTarget) closeSettings(); }}
      onClose={(event) => { if (!event.currentTarget.open) toastDialog.setSnapshot(null); }}
    >
      <div id="settingsResizeHandle" className={`settings-resize ${settingsResizeClasses}`} role="separator" tabIndex={0} aria-label="Settings width" aria-orientation="vertical" aria-controls="settingsDrawer" aria-valuemin={440} aria-valuemax={720} aria-valuenow={440}></div>
      <header className={`settings-heading ${settingsHeadingClasses}`}>
        <h1 className={"[&#settingsTitle:focus]:[outline:none]"} id="settingsTitle" tabIndex={-1} ref={setDialogAutofocus}>Settings</h1>
        <button id="settingsCloseBtn" onClick={closeSettings} className={`
          btn btn-icon [&#settingsCloseBtn]:[background:transparent]
          [&#settingsCloseBtn]:text-[color:var(--text-0)] [&#settingsCloseBtn:hover]:text-[color:var(--text-2)]
        `} type="button" aria-label="Close Settings" title="Close Settings">
          <svg className="icon" aria-hidden="true"><use href="#icon-close" /></svg>
        </button>
      </header>
      <div id="settingsContent" className={`
        settings-content flex-1 min-h-0 [overflow-y:scroll] [overscroll-behavior-y:contain]
        [scrollbar-gutter:stable] [padding:0_28px_28px] max-[420px]:[padding-inline:16px]
      `}>
        <div className={`settings-row ${settingsRowClasses}`}>
          <header className={`settings-description ${settingsDescriptionClasses}`}>
            <h2>Theme</h2>
          </header>
          <div className={`settings-controls ${settingsControlsClasses}`}>
            <div className={`theme-toggle ${themeToggleClasses}`} id="themeToggle" role="group" aria-label="Theme">
              <button data-theme-choice="light" className={themeChoice === "light" ? "theme-option active" : "theme-option"} aria-pressed={themeChoice === "light"} onClick={() => setThemeChoice("light")}>Light</button>
              <button data-theme-choice="dark" className={themeChoice === "dark" ? "theme-option active" : "theme-option"} aria-pressed={themeChoice === "dark"} onClick={() => setThemeChoice("dark")}>Dark</button>
              <button data-theme-choice="system" className={themeChoice === "system" ? "theme-option active" : "theme-option"} aria-pressed={themeChoice === "system"} onClick={() => setThemeChoice("system")}>System</button>
            </div>
          </div>
        </div>
        <div className={`settings-row ${settingsRowClasses}`}>
          <header className={`settings-description ${settingsDescriptionClasses}`}>
            <h2>Custom theme</h2>
          </header>
          <div className={`settings-controls ${settingsControlsClasses}`}>
            <div className="theme-picker-row relative flex gap-2">
              <Dropdown id="themeSelect" className={"theme-dropdown" + " " + themeSelectClasses + " " + "relative [.theme-picker-row_&]:[position:static] [.theme-picker-row_&]:w-[120px] [.theme-picker-row_&]:min-w-0 max-[420px]:[.theme-picker-row_&]:w-[105px]"} listLabel="Custom themes" placeholder="Default" controller={themeDropdown} />
              <button id="themeEditBtn" ref={themeEditButton} onClick={() => setEditingTheme(!editingTheme)} className="btn btn-ghost btn-small theme-customize flex-none" type="button" aria-expanded={editingTheme} aria-controls="themeEditor">Edit</button>
            </div>
          </div>
          <div id="themeEditor" className={(editingTheme ? "theme-editor" : "theme-editor hidden") + " " + themeEditorClasses}>
            <section className={`theme-editor-section ${themeEditorSectionClasses}`} aria-labelledby="themeColorsTitle">
              <h3 id="themeColorsTitle">Theme colors</h3>
              <div className="theme-toggle" id="themeBaseToggle" role="group" aria-label="Base theme">
                <button data-base="dark" className={theme.base === "dark" ? "theme-option active" : "theme-option"} aria-pressed={theme.base === "dark"} onClick={() => setThemeChoice("dark")}>Dark base</button>
                <button data-base="light" className={theme.base === "light" ? "theme-option active" : "theme-option"} aria-pressed={theme.base === "light"} onClick={() => setThemeChoice("light")}>Light base</button>
              </div>
              <div className="theme-color-grid grid [grid-template-columns:repeat(2,minmax(0,1fr))] [gap:8px_12px] max-[350px]:[grid-template-columns:minmax(0,1fr)]">
                <label className={`theme-color-row ${themeColorRowClasses}`}><span>Accent</span><input type="color" id="themeAccent" value={theme.accent} onInput={(event) => setThemeColor("accent", event.currentTarget.value)} onChange={(event) => setThemeColor("accent", event.currentTarget.value)} className="color-input" /></label>
                <label className={`theme-color-row ${themeColorRowClasses}`}><span>Background</span><input type="color" id="themeBackground" value={theme.background} onInput={(event) => setThemeColor("background", event.currentTarget.value)} onChange={(event) => setThemeColor("background", event.currentTarget.value)} className="color-input" /></label>
                <label className={`theme-color-row ${themeColorRowClasses}`}><span>Panels</span><input type="color" id="themePanel" value={theme.panel} onInput={(event) => setThemeColor("panel", event.currentTarget.value)} onChange={(event) => setThemeColor("panel", event.currentTarget.value)} className="color-input" /></label>
                <label className={`theme-color-row ${themeColorRowClasses}`}><span>Text</span><input type="color" id="themeText" value={theme.text} onInput={(event) => setThemeColor("text", event.currentTarget.value)} onChange={(event) => setThemeColor("text", event.currentTarget.value)} className="color-input" /></label>
              </div>
            </section>
            <section className={`theme-editor-section ${themeEditorSectionClasses}`} aria-labelledby="themePictureTitle">
              <h3 id="themePictureTitle">Backdrop picture</h3>
              <div className={`theme-editor-actions ${themeEditorActionsClasses}`}>
                <button id="themeImageBtn" onClick={() => void chooseThemeImage()} className="btn btn-ghost btn-small">Choose picture…</button>
                <button id="themeImageRemoveBtn" disabled={!theme.image} onClick={removeThemeImage} className="btn btn-ghost btn-small">Remove</button>
              </div>
              <span id="themeImageName" className="bg-image-name" role="status">{theme.image ? fileNameOf(theme.image) : "No picture"}</span>
              <div className={`theme-editor-field ${themeEditorFieldClasses}`}>
                <span>Picture fit</span>
                <Dropdown id="themeFit" className="theme-fit-dropdown [&_#themeFitOptions]:[font:400_14px/1.45_var(--font-sans)] [&_#themeFitOptions_button]:font-medium relative" listLabel="Picture fit options" placeholder="Fill window" controller={pictureFitDropdown} />
              </div>
              <label className={`theme-editor-field ${themeEditorFieldClasses}`}>
                <span>Blur</span>
                <input type="range" id="themeBlur" className="edge-slider" min="0" max="40" step="1" value={theme.blur} onChange={(event) => setThemeSlider("blur", event.currentTarget.value)} />
              </label>
              <label className={`theme-editor-field ${themeEditorFieldClasses}`}>
                <span>Dim picture</span>
                <input type="range" id="themeDim" className="edge-slider" min="0" max="90" step="1" value={theme.dim} onChange={(event) => setThemeSlider("dim", event.currentTarget.value)} />
              </label>
              <label className={`theme-editor-field ${themeEditorFieldClasses}`}>
                <span>Panel transparency</span>
                <input type="range" id="themeSeeThrough" className="edge-slider" min="0" max="80" step="1" value={theme.seeThrough} onChange={(event) => setThemeSlider("seeThrough", event.currentTarget.value)} />
              </label>
            </section>
            <div className={`theme-editor-section ${themeEditorSectionClasses}`}>
              <label className={`theme-editor-field ${themeEditorFieldClasses}`}>
                <span>Theme name</span>
                <input id="themeName" value={name} onChange={(event) => themeNameView.setSnapshot(event.currentTarget.value)} className="text-input" type="text" maxLength={40} placeholder="Optional" />
              </label>
              <div className={`theme-editor-actions ${themeEditorActionsClasses}`}>
                <button id="themeSaveBtn" onClick={() => { if (saveTheme()) { setEditingTheme(false); themeEditButton.current?.focus(); } }} className="btn btn-primary btn-small">Save theme</button>
                <div className={`theme-editor-actions ${themeEditorActionsClasses}`}>
                  <button id="themeResetBtn" onClick={resetTheme} className="btn btn-ghost btn-small">Reset</button>
                  <button id="themeDeleteBtn" disabled={!canDelete} onClick={deleteTheme} className="btn btn-ghost btn-small">Delete</button>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className={`settings-row ${settingsRowClasses}`}>
          <header className={`settings-description ${settingsDescriptionClasses}`}>
            <h2>GPU</h2>
          </header>
          <div className={`settings-controls ${settingsControlsClasses}`}>
            <div className="theme-toggle" id="gpuToggle" role="group" aria-label="GPU mode">
              <button className={gpuMode === "auto" ? "theme-option active" : "theme-option"} data-gpu="auto" aria-pressed={gpuMode === "auto"} onClick={() => void selectGpu("auto")}>Auto</button>
              <button className={gpuMode === "on" ? "theme-option active" : "theme-option"} data-gpu="on" aria-pressed={gpuMode === "on"} onClick={() => void selectGpu("on")}>On</button>
              <button className={gpuMode === "off" ? "theme-option active" : "theme-option"} data-gpu="off" aria-pressed={gpuMode === "off"} onClick={() => void selectGpu("off")}>Off</button>
            </div>
          </div>
        </div>
        <div className={"settings-row updates-row" + " " + settingsRowClasses + " " + "[grid-template-columns:minmax(0,1fr)_max-content] gap-y-2"}>
          <header className={`settings-description ${settingsDescriptionClasses}`}>
            <h2>Updates</h2>
            <p className={(version ? "settings-version" : "settings-version hidden") + " " + "[margin:2px_0_0] text-[color:var(--text-2)] text-[13px]"} id="appVersion">{version ? `bgaway v${version}` : ""}</p>
          </header>
          <button id="checkUpdatesBtn" disabled={updates.checking} onClick={() => void checkForUpdates()} className="btn btn-ghost btn-small">Check now</button>
          <p className="settings-hint update-status [grid-column:1_/_-1] [overflow-wrap:anywhere] [text-wrap:pretty]" id="updateStatus" role="status">{updates.status}</p>
          <button id="openUpdateBtn" className={(updates.url ? "btn btn-primary btn-small" : "btn btn-primary btn-small hidden") + " " + "[&#openUpdateBtn]:[grid-column:1_/_-1] [&#openUpdateBtn]:[justify-self:start]"} onClick={() => void openUpdatePage()}>Open download page</button>
        </div>

        <section id="modelManagement" className={"settings-row settings-models " + settingsRowBase + " [grid-template-columns:minmax(0,1fr)] [align-items:start] [padding:22px_0_9px]"} aria-labelledby="modelsTitle">
          <header className={`settings-description ${settingsDescriptionClasses}`}>
            <h2 id="modelsTitle">Custom models</h2>
          </header>
          <form id="addModelForm" onSubmit={(event) => { event.preventDefault(); void addCustomModel(); }} className="model-form grid gap-[13px]">
            <div className={`
              model-file-picker flex items-center flex-wrap gap-3 min-w-0 [&_.btn]:flex-none
              [&_.bg-image-name]:[flex:1_1_100px] [&_.bg-image-name]:text-[14px]
            `}>
              <button type="button" id="addModelChooseBtn" onClick={() => void chooseCustomModel()} className="btn btn-ghost">Choose .onnx file</button>
              <span id="addModelFile" className="bg-image-name" aria-live="polite">{modelForm.fileName}</span>
            </div>
            <label className={`model-field ${modelFieldClasses}`}>Name
              <input id="addModelName" className="text-input" type="text" maxLength={60} placeholder="My BiRefNet" />
            </label>
            <label className={`model-field ${modelFieldClasses}`}>Description
              <input id="addModelDesc" className="text-input" type="text" maxLength={200} placeholder="Fine-tuned for product photos" />
            </label>
            <div className="model-field-pair grid [grid-template-columns:minmax(0,2.1fr)_minmax(0,1fr)] gap-3">
              <div className={`model-field ${modelFieldClasses}`}>
                <label htmlFor="addModelKindTrigger">Architecture</label>
                <Dropdown id="addModelKind" className="architecture-dropdown relative [&_.dropdown-options]:[inset:auto_0_calc(100%_+_5px)]" triggerId="addModelKindTrigger" listLabel="Architecture presets" placeholder="BiRefNet (1024)" controller={architectureDropdown} />
              </div>
              <label className={`model-field ${modelFieldClasses}`}>Input size
                <input id="addModelSize" className={`text-input ${addModelSizeClasses}`} type="number" min="64" max="4096" defaultValue="1024" />
              </label>
            </div>
            <button id="addModelBtn" disabled={modelForm.adding} className="btn btn-primary"><span id="addModelLabel">{modelForm.adding ? "Adding…" : "Add model"}</span></button>
          </form>
          <CustomModelList />
          <ModelDownloads />
        </section>
      </div>
    </dialog>
  );
}
