import logo from "../assets/bgaway-mark.png";
import { brushView } from "../features/workspace/touchupBrush";
import { useSyncExternalStore } from "react";
import { themeBackdrop } from "../features/settings/themeManager";
import { useStudio } from "../useStudio";
import { BatchPreview } from "./BatchPreview";
import { Editor } from "./Editor";
import { Home } from "./Home";
import { Icons } from "./Icons";
import { SettingsDrawer } from "./SettingsDrawer";
import { TitleBar } from "./TitleBar";
import { Toast } from "./Toast";

function ThemeBackdrop() {
  const backdrop = useSyncExternalStore(themeBackdrop.subscribe, themeBackdrop.getSnapshot);
  const theme = backdrop?.theme;
  return (
    <div id="appBg" className={(theme ? "app-bg" : "app-bg hidden") + " " + "fixed inset-0 z-0 overflow-hidden pointer-events-none"} aria-hidden="true">
      <div id="appBgImage" className="app-bg-image absolute inset-0 [background-position:center] [background-repeat:no-repeat] [background-size:cover]" style={theme && {
        inset: theme.blur > 0 ? `${-theme.blur * 2}px` : "0",
        filter: theme.blur > 0 ? `blur(${theme.blur}px)` : "none",
        backgroundImage: `url("${backdrop.imageUrl}")`,
        backgroundSize: theme.fit === "tile" ? "auto" : theme.fit,
        backgroundRepeat: theme.fit === "tile" ? "repeat" : "no-repeat",
      }} />
      <div id="appBgDim" className="app-bg-dim absolute inset-0 [background:var(--bg-0)] opacity-0" style={theme && { opacity: theme.dim / 100 }} />
    </div>
  );
}

function BrushCursor() {
  const diameter = useSyncExternalStore(brushView.subscribe, () => brushView.getSnapshot().diameter);
  return <div id="brushCursor" className={`
    brush-cursor hidden fixed z-[260] pointer-events-none rounded-[50%] [border:1.5px_solid_#ffffff]
    [box-shadow:0_0_0_1px_rgba(0,0,0,0.65)] [transform:translate(-50%,-50%)]
  `} style={{ width: diameter, height: diameter }} />;
}

export function App() {
  useStudio();
  return (
    <>
      <title>bgaway</title>
      <link rel="icon" type="image/png" href={logo} />
      <ThemeBackdrop />
      <Icons />
      <TitleBar />
      <a className={`
        skip-link [position:fixed] z-20 top-2 left-3 [padding:8px_12px] [background:var(--bg-1)]
        text-[color:var(--text-0)] [&:not(:focus)]:[clip-path:inset(50%)]
      `} href="#mainContent">Skip to workspace</a>
      <main id="mainContent" className="app flex flex-1 min-h-0 relative z-[1]" tabIndex={-1}>
        <Home />
        <Editor />
      </main>
      <BatchPreview />
      <SettingsDrawer />
      <Toast />
      <BrushCursor />
    </>
  );
}
