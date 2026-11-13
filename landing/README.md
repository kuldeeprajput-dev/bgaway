# bgaway website

The website is a separate Next.js App Router project with TypeScript and Tailwind CSS v4. Run these commands from the repository root:

```sh
npm --prefix landing ci
npm --prefix landing run dev
```

Open http://localhost:3000. Features and Models are on the home page at `/#features` and `/#models`. The `/features` route redirects to the home section. Installers are at `/download`.

Run `npm --prefix landing run build` to build the site and `npm --prefix landing run start` to serve the production build. When using a managed Next.js host, use `landing` as the project root.

## Installers

Linux serves `bgaway_1.0.0_amd64.deb` and `bgaway_1.0.0_amd64.AppImage` when present in `public/downloads/`, which is ignored by Git. To serve packages from your release host, set `BGAWAY_LINUX_DOWNLOAD` for the `.deb` and `BGAWAY_LINUX_APPIMAGE_DOWNLOAD` for the AppImage. Windows and macOS use `BGAWAY_WINDOWS_DOWNLOAD` and `BGAWAY_MACOS_DOWNLOAD`. All installer URLs must use HTTPS. The site offers source-build instructions for platforms without a configured installer.

The home and features previews use an original sample portrait with a cutout processed locally using bgaway’s Fast model. The site uses a monochrome vector adaptation of the desktop icon.
