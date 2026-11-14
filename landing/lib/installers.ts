import { stat } from "node:fs/promises";
import { join } from "node:path";
import { repository } from "./product";

export type Installer = { href: string; description: string; label?: string; local?: boolean; sizeBytes?: number };

type ReleaseAsset = {
  name: string;
  state: string;
  size: number;
  browser_download_url: string;
};

const latestReleaseUrl = `${repository.replace("github.com/", "api.github.com/repos/")}/releases/latest`;

function remoteInstaller(value: string | undefined, description: string): Installer | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? { href: url.href, description } : null;
  } catch {
    return null;
  }
}

async function linuxInstaller(value: string | undefined, filename: string, description: string, label: string): Promise<Installer | null> {
  const remote = remoteInstaller(value, description);
  if (remote) return { ...remote, label };
  try {
    const file = await stat(join(process.cwd(), "public", "downloads", filename));
    if (!file.isFile() || file.size <= 0) return null;
    return {
      href: `/downloads/${filename}`,
      description: "v1.0.0 · x86-64",
      label,
      local: true,
      sizeBytes: file.size,
    };
  } catch {
    return null;
  }
}

async function latestReleaseInstallers() {
  try {
    const response = await fetch(latestReleaseUrl, {
      headers: { Accept: "application/vnd.github+json" },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const { tag_name: tag, assets } = await response.json() as { tag_name: string; assets: ReleaseAsset[] };
    if (typeof tag !== "string" || !Array.isArray(assets)) return null;

    const version = tag.replace(/^v/, "");
    function installer(suffix: string, platform: string, label?: string): Installer | null {
      const filename = `bgaway_${version}_${suffix}`;
      const asset = assets.find((candidate) => candidate.name === filename && candidate.state === "uploaded");
      const download = remoteInstaller(asset?.browser_download_url, `${tag} · ${platform}`);
      return download ? { ...download, label, sizeBytes: asset?.size } : null;
    }

    return {
      windows: installer("x64-setup.exe", "Windows x64"),
      macos: installer("aarch64.dmg", "Apple Silicon"),
      linux: installer("amd64.deb", "Debian package · x86-64", ".deb"),
      linuxAppImage: installer("amd64.AppImage", "AppImage · x86-64", "AppImage"),
    };
  } catch {
    return null;
  }
}

export async function availableInstallers() {
  const latest = await latestReleaseInstallers();
  if (latest) return latest;

  const [linux, linuxAppImage] = await Promise.all([
    linuxInstaller(process.env.BGAWAY_LINUX_DOWNLOAD, "bgaway_1.0.0_amd64.deb", "Debian package", ".deb"),
    linuxInstaller(process.env.BGAWAY_LINUX_APPIMAGE_DOWNLOAD, "bgaway_1.0.0_amd64.AppImage", "AppImage · x86-64", "AppImage"),
  ]);
  return {
    linux,
    linuxAppImage,
    windows: remoteInstaller(process.env.BGAWAY_WINDOWS_DOWNLOAD, "Windows installer"),
    macos: remoteInstaller(process.env.BGAWAY_MACOS_DOWNLOAD, "macOS installer"),
  };
}
