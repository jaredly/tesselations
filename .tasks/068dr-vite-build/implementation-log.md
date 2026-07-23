# Implementation log

- Reviewed the inline research decisions: use relative asset paths, build the
  root workspace dependency first, emit to `dist-web`, and omit a preview
  script.
- Added a `web` mode branch to the existing Vite config so the web build uses
  `index.html` without changing the library build configuration.
- Added the self-contained `build:web` package script and ignored its generated
  output directory.
- Ran `build:web`; it built the root package first and emitted `index.html` plus
  hashed CSS and JavaScript under `draw/dist-web`. The generated HTML uses
  `./assets/...` URLs as requested.
- Verified the normal Studio library build, Studio typecheck, and all 65 Studio
  unit tests still pass. The library build continues to emit `dist/index.js`,
  declarations, and the exported stylesheet.
- Served the built artifact and checked desktop and mobile Chromium screenshots;
  both rendered the Studio and its tile previews without missing assets or
  visible overlap.

## Issues and workarounds

- The sandbox initially denied the preview server's local port with `EPERM`.
  Restarting the same Vite preview command with approved local-server access
  resolved it.
- The in-app browser integration failed to initialize with `Cannot redefine
  property: process`, including after resetting its session. Used the installed
  Playwright CLI against the same preview URL for desktop and mobile rendering
  checks instead. This was a verification-environment issue; no application or
  build bug was found.
- As identified during research, Vite 7's `--app` flag does not unset this
  repository's configured `build.lib` object. The dedicated `web` mode branch
  is the required workaround and correctly selects `index.html`.
