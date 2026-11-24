# bgaway website

The website is a separate Next.js App Router project with TypeScript and Tailwind CSS v4. Run these commands from the repository root:

```sh
npm --prefix landing ci
npm --prefix landing run dev
```

Open http://localhost:3000. Features and Models are on the home page at `/#features` and `/#models`. The `/features` route redirects to the home section. Installers are at `/download`.

Run `npm --prefix landing run build` to build the site and `npm --prefix landing run start` to serve the production build. When using a managed Next.js host, use `landing` as the project root.

## Installers

The download page reads the latest published stable GitHub release and refreshes its installer links about every five minutes. Publish a release tagged `v<version>` with the installer assets from the build workflow. New releases require no Vercel environment changes or redeploy.

If release lookup fails, the page can use HTTPS links in `BGAWAY_WINDOWS_DOWNLOAD`, `BGAWAY_MACOS_DOWNLOAD`, `BGAWAY_LINUX_DOWNLOAD` (.deb), and `BGAWAY_LINUX_APPIMAGE_DOWNLOAD`. Linux also checks for `bgaway_1.0.0_amd64.deb` and `bgaway_1.0.0_amd64.AppImage` in the Git-ignored `public/downloads/` folder. Platforms without an installer show source-build instructions.

The homepage shows a light or dark version of the project README’s editor preview to match the site theme. The interactive editor tools demo uses the same fox, with a cutout processed locally using the U²-Net-P model from bgaway’s Fast profile. The site uses a monochrome vector adaptation of the desktop icon.
