import { ChevronDown, SlidersHorizontal } from "lucide-react";
import Image from "next/image";
import { InspectorPreview } from "../components/inspector-preview";
import { DownloadLink } from "../components/site-shell";
import { models } from "../lib/product";
import { homeDescription, siteUrl } from "../lib/seo";
import editorPreviewDark from "../public/images/editor-preview-dark.webp";
import editorPreviewLight from "../public/images/editor-preview-light.webp";

const editorPreviews = [
  { image: editorPreviewLight, theme: "light", visibility: "block dark:hidden" },
  { image: editorPreviewDark, theme: "dark", visibility: "hidden dark:block" },
] as const;

const software = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "bgaway",
  url: `${siteUrl}/`,
  description: homeDescription,
  applicationCategory: "MultimediaApplication",
  operatingSystem: "Windows, macOS, Linux",
  isAccessibleForFree: true,
  offers: { "@type": "Offer", price: 0, priceCurrency: "USD", url: `${siteUrl}/download` },
};

const features = [
  { title: "Single & batch processing", description: "Process a photo or a whole folder. Export individual images or a ZIP." },
  { title: "Edge refinement", description: "Soften edges, reduce color fringing, and touch up details with Restore and Erase." },
  { title: "Backdrops & framing", description: "Keep transparency, add a backdrop, or set your own output size." },
  { title: "Workspace themes", description: "Choose light or dark, or save and share a custom theme." },
];

export default function HomePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(software).replace(/</g, "\\u003c") }} />
      <section className="site-width pt-9 text-center max-sm:pt-8 max-sm:text-left sm:pt-12" aria-labelledby="hero-title">
        <h1 id="hero-title" className="display-title mx-auto max-w-[950px] max-sm:text-[clamp(1.875rem,8.9vw,2.65rem)] max-sm:leading-[1.08]">
          <span className="headline-ink max-sm:block">Remove backgrounds</span><br className="hidden lg:block" />{" "}
          <span className="headline-ink max-sm:block"><span className="headline-accent">locally</span>, at full resolution.</span>
        </h1>
        <p className="body-copy mx-auto mt-5 max-w-[620px] max-sm:hidden sm:mt-6">
          Edit one photo or process a whole folder in one batch.<br />
          Runs offline with Rust and ONNX Runtime.
        </p>
        <p className="body-copy mt-3 max-w-[38ch] sm:hidden">Cut out one photo or process a whole folder at once. Your images stay on your device.</p>
        <div className="mt-7 max-sm:mt-5 sm:mt-10"><DownloadLink /></div>
        <p className="mt-3 text-xs leading-relaxed text-muted sm:hidden">Windows · macOS · Linux</p>
        <p className="mt-5 text-[13px] leading-relaxed text-muted max-sm:hidden sm:mt-6">Windows · macOS · Linux · PNG, JPG, WebP, BMP, TIFF &amp; GIF</p>
        <div className="mt-9 max-sm:mt-6 sm:mt-[46px]">
          {editorPreviews.map(({ image, theme, visibility }) => (
            <Image
              key={theme}
              src={image}
              sizes="(min-width: 1080px) 1040px, (min-width: 640px) calc(100vw - 2.5rem), calc(100vw - 2rem)"
              alt={`The bgaway editor in ${theme} mode, with the original photo and its cutout side by side`}
              className={`h-auto w-full rounded-[10px] border border-rule max-sm:rounded-md ${visibility}`}
            />
          ))}
        </div>
      </section>

      <section id="features" className="site-width mt-18 max-sm:mt-14 sm:mt-[120px]" aria-labelledby="features-title">
        <div className="text-center max-sm:text-left">
          <h2 id="features-title" className="section-title headline-ink">From cutout to export.</h2>
          <p className="body-copy mx-auto mt-5 max-w-[520px] max-sm:mx-0 max-sm:mt-3 max-sm:text-[15px]">Process, refine, and export your photos on your device, at their original resolution or a size you choose.</p>
        </div>
        <dl className="reference-card mt-8 divide-y divide-rule max-sm:mt-5 max-sm:rounded-none max-sm:border-x-0 sm:mt-12">
          {features.map(({ title, description }) => (
            <div key={title} className="grid gap-1 px-5 py-4 max-sm:px-0 max-sm:py-3.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:gap-6 md:px-8 md:py-5">
              <dt className="text-sm font-semibold sm:text-[15px]">{title}</dt>
              <dd className="text-sm leading-relaxed text-muted sm:text-[15px]">{description}</dd>
            </div>
          ))}
        </dl>
        <details className="group/editor mt-4">
          <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-md px-2 text-sm font-medium text-muted hover:bg-quiet hover:text-ink max-sm:w-full max-sm:bg-quiet max-sm:px-3 max-sm:text-ink [&::-webkit-details-marker]:hidden">
            <SlidersHorizontal size={16} aria-hidden="true" />
            Try the editor tools
            <ChevronDown size={15} className="group-open/editor:rotate-180 motion-safe:transition-transform max-sm:ml-auto" aria-hidden="true" />
          </summary>
          <div className="mt-3"><InspectorPreview /></div>
        </details>
      </section>

      <section id="models" className="site-width mt-18 max-sm:mt-14 sm:mt-[120px]" aria-labelledby="models-title">
        <div className="text-center max-sm:text-left">
          <h2 id="models-title" className="section-title headline-ink">Four AI profiles. Or bring your own.</h2>
          <p className="body-copy mx-auto mt-5 max-w-[465px] max-sm:mx-0 max-sm:mt-3 max-sm:text-[15px]">Pick speed for quick previews or BiRefNet for hair and translucent edges, or import your own <code className="text-[0.88em]">.onnx</code> model.</p>
        </div>
        <ul aria-label="Model profiles" className="mt-5 divide-y divide-rule border-y border-rule sm:hidden">
          {models.map(({ name, engine, input, use }) => (
            <li key={name} className="grid gap-1 py-3.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <h3 className={`text-sm font-semibold ${name === "Best+" ? "text-accent" : ""}`}>{name}</h3>
                <span className="text-xs whitespace-nowrap text-muted tabular-nums">{input}</span>
              </div>
              <p className="text-sm">{use}</p>
              <code className="text-xs wrap-anywhere text-muted">{engine}</code>
            </li>
          ))}
        </ul>
        <div className="reference-card mt-8 overflow-hidden max-sm:hidden md:mt-14">
          <table className="w-full border-collapse text-left text-[13px] sm:text-[15px]">
            <caption className="sr-only">Built-in background removal models</caption>
            <thead className="font-mono text-[11px] text-muted uppercase sm:text-sm">
              <tr className="border-b border-rule">
                <th scope="col" className="p-3 font-normal md:p-8">Profile</th>
                <th scope="col" className="py-3 pr-2 font-normal md:py-8 md:pr-8">Engine</th>
                <th scope="col" className="hidden py-3 pr-3 font-normal sm:table-cell md:py-8 md:pr-8">Input</th>
                <th scope="col" className="py-3 pr-3 font-normal md:py-8 md:pr-8">Best for</th>
              </tr>
            </thead>
            <tbody>
              {models.map(({ name, engine, input, use }) => (
                <tr key={name} className="border-b border-rule align-top last:border-0">
                  <th scope="row" className={`p-3 font-semibold md:px-8 md:py-5 ${name === "Best+" ? "text-accent" : ""}`}>{name}</th>
                  <td className="py-3 pr-2 font-mono break-all sm:break-normal md:py-5 md:pr-8">{engine}</td>
                  <td className="hidden py-3 pr-3 font-mono whitespace-nowrap sm:table-cell md:py-5 md:pr-8">{input}</td>
                  <td className="py-3 pr-3 md:py-5 md:pr-8">{use}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="site-width mt-18 mb-18 max-sm:my-9 sm:mt-[100px] sm:mb-[96px]" aria-labelledby="release-title">
        <div className="flex flex-wrap items-center justify-between gap-6 rounded-[20px] bg-[#1c1d20] px-6 py-9 text-white max-sm:flex-col max-sm:items-start max-sm:gap-4 max-sm:rounded-xl max-sm:px-4 max-sm:py-5 sm:px-10 sm:py-12 dark:bg-quiet">
          <div>
            <h2 id="release-title" className="section-title max-sm:text-2xl max-sm:leading-tight">Keep your edits local.</h2>
            <p className="mt-3 max-w-[50ch] text-[15px] leading-relaxed text-[#c5c8d0] max-sm:mt-2 max-sm:text-sm">Free, MIT-licensed software that runs offline once your models are installed.</p>
          </div>
          <DownloadLink onDark />
        </div>
      </section>
    </>
  );
}
