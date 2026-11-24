import type { Metadata } from "next";

export const siteUrl = "https://bgaway.vercel.app";
export const homeTitle = "bgaway — Offline Background Remover for Desktop";
export const homeDescription = "Remove photo backgrounds offline on Windows, macOS, and Linux. Process one image or a whole folder, refine edges, and export at full resolution.";

const shareImage = {
  url: "/images/social-preview.jpg",
  width: 1200,
  height: 630,
  alt: "bgaway showing the original fox photo and its transparent cutout side by side",
};

export function pageMetadata({ title, description, path, shareTitle = title }: {
  title: string;
  description: string;
  path: string;
  shareTitle?: string;
}): Metadata {
  const share = { title: shareTitle, description, images: [shareImage] };

  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { ...share, type: "website", siteName: "bgaway", locale: "en_US", url: path },
    twitter: { ...share, card: "summary_large_image" },
  };
}
