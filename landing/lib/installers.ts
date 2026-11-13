import { stat } from "node:fs/promises";
import { join } from "node:path";

export type Installer = { href: string; description: string; label?: string; local?: boolean };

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
      description: `v1.0.0 · x86-64 · ${Math.round(file.size / 1024 ** 2)} MiB`,
      label,
      local: true,
    };
  } catch {
    return null;
  }
}

export async function availableInstallers() {
  const [linux, linuxAppImage] = await Promise.all([
    linuxInstaller(process.env.BGAWAY_LINUX_DOWNLOAD, "bgaway_1.0.0_amd64.deb", "Debian package", "Download .deb"),
    linuxInstaller(process.env.BGAWAY_LINUX_APPIMAGE_DOWNLOAD, "bgaway_1.0.0_amd64.AppImage", "AppImage · x86-64", "Download AppImage"),
  ]);
  return {
    linux,
    linuxAppImage,
    windows: remoteInstaller(process.env.BGAWAY_WINDOWS_DOWNLOAD, "Windows installer"),
    macos: remoteInstaller(process.env.BGAWAY_MACOS_DOWNLOAD, "macOS installer"),
  };
}
