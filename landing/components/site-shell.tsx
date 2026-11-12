import Link from "next/link";
import { ArrowDownToLine } from "lucide-react";
import { repository } from "../lib/product";
import { ScrollHeader } from "./scroll-header";

function Brand({ footer = false }: { footer?: boolean }) {
  return (
    <Link href="/" className={`inline-flex shrink-0 text-lg font-semibold tracking-tight ${footer ? "text-muted" : "max-sm:min-h-11 max-sm:items-center"}`} aria-label="bgaway home">
      bgaway
    </Link>
  );
}

export function DownloadLink({ onDark = false }: { onDark?: boolean }) {
  return (
    <Link className={onDark ? "button button-light" : "button"} href="/download">
      Download bgaway <ArrowDownToLine size={16} aria-hidden="true" />
    </Link>
  );
}

export function SiteHeader() {
  return (
    <ScrollHeader>
      <div className="site-width flex min-h-(--site-header-height) items-center justify-between gap-x-4 max-sm:gap-x-2">
        <Brand />
        <nav aria-label="Main" className="flex items-center gap-x-4 text-sm text-[#434345] max-sm:gap-x-1 max-sm:text-[13px] sm:gap-x-7 sm:text-[15px]">
          <Link href="/#features" className="inline-flex min-h-10 items-center hover:text-ink max-sm:min-h-11 max-sm:px-1.5">Features</Link>
          <Link href="/#models" className="hidden min-h-10 items-center hover:text-ink max-sm:inline-flex max-sm:min-h-11 max-sm:px-1.5 md:inline-flex">Models</Link>
          <Link href="/download" className="hidden min-h-10 items-center hover:text-ink sm:inline-flex">Download</Link>
          <a href={repository} className="hidden min-h-10 items-center hover:text-ink md:inline-flex" title="GitHub repository · access required">GitHub</a>
          <Link href="/download" className="inline-flex min-h-11 items-center rounded-md bg-quiet px-3 font-semibold text-ink hover:bg-rule sm:hidden">Download</Link>
        </nav>
        <Link href="/download" className="hidden min-h-11 items-center rounded-full bg-quiet px-5 text-[15px] font-medium hover:bg-rule sm:inline-flex">Download</Link>
      </div>
    </ScrollHeader>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-width border-t border-rule py-10 max-sm:py-7 sm:pt-12 sm:pb-13">
      <div className="flex flex-wrap justify-between gap-x-8 gap-y-5 max-sm:gap-y-2">
        <div className="grid gap-2.5">
          <Brand footer />
          <p className="text-[13px] leading-relaxed text-muted">
            Free, MIT-licensed software by{" "}
            <a href="https://github.com/kuldeeprajput-dev" className="font-medium underline decoration-rule underline-offset-3 hover:text-ink">kuldeeprajput-dev</a>.
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap items-start gap-x-6 gap-y-2 pt-1.5 text-sm text-muted max-sm:gap-x-4 max-sm:gap-y-0 max-sm:[&_a]:inline-flex max-sm:[&_a]:min-h-11 max-sm:[&_a]:items-center">
          <Link className="hover:text-ink" href="/#features">Features</Link>
          <Link className="hover:text-ink" href="/download">Download</Link>
          <a className="hover:text-ink" href={repository} title="GitHub repository · access required">GitHub</a>
        </nav>
      </div>
    </footer>
  );
}
