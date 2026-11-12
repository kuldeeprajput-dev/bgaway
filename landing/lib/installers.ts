import { stat } from "node:fs/promises";
import { join } from "node:path";

const linuxFile = "bgaway_1.0.0_amd64.deb";

export type Installer = { href: string; description: string; local?: boolean };

function remoteInstaller(value: string | undefined, description: string): Installer | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? { href: url.href, description } : null;
  } catch {
    return null;
  }
}

async function linuxInstaller(): Promise<Installer | null> {
  const remote = remoteInstaller(process.env.BGAWAY_LINUX_DOWNLOAD, "Debian package");
  if (remote) return remote;
  try {
    const file = await stat(join(process.cwd(), "public", "downloads", linuxFile));
    if (!file.isFile() || file.size <= 0) return null;
    return {
      href: `/downloads/${linuxFile}`,
      description: `v1.0.0 · x86-64 · ${Math.round(file.size / 1024 ** 2)} MiB`,
      local: true,
    };
  } catch {
    return null;
  }
}

export async function availableInstallers() {
  return {
    linux: await linuxInstaller(),
    windows: remoteInstaller(process.env.BGAWAY_WINDOWS_DOWNLOAD, "Windows installer"),
    macos: remoteInstaller(process.env.BGAWAY_MACOS_DOWNLOAD, "macOS installer"),
  };
}
