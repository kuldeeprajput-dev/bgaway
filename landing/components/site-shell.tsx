import Image from "next/image";
import Link from "next/link";
import { ArrowDownToLine, ArrowUpRight } from "lucide-react";
import { repository } from "../lib/product";
import { HeaderActions } from "./header-actions";
import { ScrollHeader } from "./scroll-header";

function Brand({ footer = false }: { footer?: boolean }) {
  return (
    <Link href="/" className={`inline-flex shrink-0 items-center gap-2 text-lg font-semibold tracking-tight ${footer ? "text-muted" : "min-h-11 min-w-11 justify-self-start"}`} aria-label="bgaway home">
      {!footer && <Image src="/images/bgaway-web-mark.svg" alt="" width={26} height={26} className="shrink-0 dark:invert" />}
      <span className={footer ? undefined : "max-[360px]:sr-only"}>bgaway</span>
    </Link>
  );
}

export function DownloadLink({ onDark = false }: { onDark?: boolean }) {
  return (
    <Link className={`button max-sm:min-h-11 max-sm:px-4 max-sm:py-2${onDark ? " button-light" : ""}`} href="/download">
      Download bgaway <ArrowDownToLine size={16} aria-hidden="true" />
    </Link>
  );
}

export function SiteHeader() {
  const navLink = "inline-flex min-h-11 items-center gap-1 rounded-md px-1.5 text-[13px] font-medium text-muted hover:bg-quiet hover:text-ink sm:px-2.5 sm:text-sm";

  return (
    <ScrollHeader>
      <div className="site-width grid min-h-(--site-header-height) grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 sm:grid-cols-[1fr_auto_1fr] sm:gap-x-4">
        <Brand />
        <nav aria-label="Main" className="hidden items-center justify-center gap-x-2 sm:flex">
          <Link href="/#features" className={navLink}>Features</Link>
          <Link href="/#models" className={navLink}>Models</Link>
          <a href={repository} className={navLink} title="GitHub repository · access required">
            GitHub <ArrowUpRight size={13} aria-hidden="true" />
          </a>
        </nav>
        <HeaderActions />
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
