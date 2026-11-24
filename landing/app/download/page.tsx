import { Apple, ArrowDownToLine, ArrowRight, PanelsTopLeft, Terminal } from "lucide-react";
import { availableInstallers } from "../../lib/installers";
import { licenseUrl, repository } from "../../lib/product";
import { pageMetadata } from "../../lib/seo";

export const metadata = pageMetadata({
  title: "Download for Windows, macOS, and Linux",
  description: "Download bgaway, a free offline background remover for Windows x64, macOS on Apple Silicon, and Linux x86-64, or build it from source.",
  path: "/download",
  shareTitle: "Download bgaway for Windows, macOS, and Linux",
});

export const revalidate = 300;

const platforms = [
  { key: "windows", name: "Windows", icon: PanelsTopLeft, description: "DirectML acceleration on supported hardware." },
  { key: "macos", name: "macOS", icon: Apple, description: "CoreML acceleration on supported hardware." },
  { key: "linux", name: "Linux", icon: Terminal, description: "CPU processing with optional experimental WebGPU acceleration." },
] as const;

export default async function DownloadPage() {
  const installers = await availableInstallers();
  return (
    <section className="site-width pt-9 pb-16 max-sm:pt-8 max-sm:pb-12 sm:pt-12 sm:pb-[90px]" aria-labelledby="download-title">
      <div className="text-center max-sm:text-left">
        <h1 id="download-title" className="display-title"><span className="headline-ink">Get</span>{" "}<span className="headline-accent">bgaway</span></h1>
        <p className="body-copy mx-auto mt-5 max-w-[535px] max-sm:mx-0 max-sm:mt-3 sm:mt-7">Choose your platform. Free, MIT-licensed, and runs locally. No account needed.</p>
      </div>
      <ul className="mt-8 grid gap-4 max-sm:mt-6 max-sm:gap-3 md:mt-[51px] md:grid-cols-3 md:gap-5">
        {platforms.map(({ key, name, icon: Icon, description }) => {
          const downloads = [installers[key], key === "linux" ? installers.linuxAppImage : null]
            .filter((installer) => installer !== null)
            .map((installer, index) => ({
              installer,
              size: installer.sizeBytes ? `${Math.round(installer.sizeBytes / 1_000_000)} MB` : null,
              sizeId: `${key}-download-${index}-size`,
            }));
          const paired = downloads.length > 1;
          const summary = paired ? "Linux x86-64" : downloads[0]?.installer.description ?? "Prebuilt installer unavailable";
          return (
            <li key={key} className="reference-card flex flex-col p-5 max-sm:rounded-xl max-sm:p-4 sm:p-6">
              <div className="flex items-center gap-3">
                <span className="feature-icon" aria-hidden="true"><Icon size={23} strokeWidth={1.7} /></span>
                <h2 className="text-[25px] leading-tight font-semibold tracking-tight max-sm:text-lg">{name}</h2>
              </div>
              <p className="mt-4 mb-5 text-[15px] leading-relaxed text-muted max-sm:mt-2.5 max-sm:mb-3 max-sm:text-sm">{description}</p>
              <p className="mt-auto flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 border-t border-rule pt-3 pb-3 text-xs text-muted">
                <span>{summary}</span>
                {downloads.some(({ size }) => size) && (
                  <span className="ml-auto flex flex-wrap justify-end gap-x-2 gap-y-1 tabular-nums">
                    {downloads.map(({ installer, size, sizeId }) => size && (
                      <span key={sizeId} id={sizeId} className="whitespace-nowrap">
                        {paired ? `${installer.label} ` : ""}{size}
                      </span>
                    ))}
                  </span>
                )}
              </p>
              {downloads.length ? (
                <div className={paired ? "grid grid-cols-2 gap-2" : undefined}>
                  {downloads.map(({ installer, size, sizeId }, index) => (
                    <a
                      key={sizeId}
                      href={installer.href}
                      className={`button w-full max-sm:min-h-11 max-sm:py-2${paired ? " px-2" : ""}${index > 0 ? " button-secondary" : ""}`}
                      download={installer.local || undefined}
                      aria-describedby={size ? sizeId : undefined}
                    >
                      <span><span className={paired ? "sr-only" : undefined}>Download </span>{installer.label ?? `for ${name}`}</span>
                      <ArrowDownToLine size={16} className={paired ? "hidden shrink-0 min-[980px]:block" : "shrink-0"} aria-hidden="true" />
                    </a>
                  ))}
                </div>
              ) : (
                <a href="#source" className="button button-secondary w-full">Build for {name} <ArrowRight size={16} aria-hidden="true" /></a>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-8 text-center text-sm leading-relaxed text-muted max-sm:mt-6 max-sm:text-left md:mt-10 md:text-[15px]">
        Tauri · Rust · ONNX Runtime · <a href={repository} className="text-accent hover:underline" title="GitHub repository · access required">Browse source on GitHub</a> · <a href={licenseUrl} className="hover:underline" title="GitHub repository · access required">MIT License</a>
      </p>

      <div id="source" tabIndex={-1} className="reference-card mx-auto mt-10 max-w-[640px] p-5 max-sm:mt-6 max-sm:rounded-xl max-sm:p-4 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold tracking-tight">Build from source</h2>
          <a href="#download-title" className="text-sm text-accent hover:underline">Back to downloads</a>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-muted">Installers for some platforms are unavailable. In your bgaway checkout, follow the README to set up Node.js, Rust, Tauri’s system dependencies, and the ONNX models. Build on your target platform.</p>
        <pre className="mt-3 overflow-x-auto rounded-md bg-quiet p-3 text-sm leading-relaxed"><code>{"npm install\nnpm run tauri build"}</code></pre>
      </div>
    </section>
  );
}
