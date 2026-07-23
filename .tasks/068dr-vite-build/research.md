# Studio web-build research

## Summary

The Studio already has a standalone Vite application entry at `draw/index.html`,
which loads `draw/src/main.tsx`. Its current Vite configuration always selects
library mode, however, so the existing `build` script produces the publishable
React package from `src/index.ts` instead of building the HTML application.

The recommended change is to make `draw/vite.config.ts` return an application
configuration when Vite runs in a dedicated `web` mode, then add this script to
`draw/package.json`:

```json
"build:web": "vite build --mode web"
```

The web branch should set `build.outDir` to `dist-web`. It must omit `build.lib`
and the library-only externals so Vite uses `index.html`, bundles React and the
`tessellations` dependency, and emits a directly deployable static application.
The existing library branch and `build` script should remain unchanged.

`dist-web` should also be ignored in the root `.gitignore`. Keeping web output
separate from `draw/dist` prevents an application build from deleting,
overwriting, or accidentally becoming part of the npm package's library
artifacts.

## Current behavior

`draw/package.json` currently defines:

```json
"build": "pnpm run clean && tsc -p tsconfig.build.json && vite build && cp src/styles.css dist/styles.css"
```

That command serves several package-publication requirements at once:

* `tsc` emits declarations into `draw/dist`;
* Vite's `build.lib.entry` compiles `draw/src/index.ts` to `dist/index.js`;
* React, React DOM, and `tessellations` remain external for package consumers;
* `emptyOutDir: false` preserves the declarations while Vite writes JavaScript;
  and
* the final copy provides the separately exported `dist/styles.css`.

Those settings are correct for the `tessellations-studio` npm package but are
the opposite of an application build. A web build must begin at `index.html`,
follow `src/main.tsx`, and include runtime dependencies in browser assets.

The standalone entry is already complete: `index.html` provides `#root` and
loads `/src/main.tsx`; `main.tsx` mounts `App` and imports both the reusable
component stylesheet and standalone-shell stylesheet. No application source
change is needed.

## Recommended configuration

Use Vite's existing config-function form and reserve `web` as the build mode:

```ts
import {defineConfig} from 'vite';

export default defineConfig(({mode}) => {
    if (mode === 'web') {
        return {
            build: {
                outDir: 'dist-web',
            },
        };
    }

    return {
        build: {
            emptyOutDir: false,
            lib: {
                entry: 'src/index.ts',
                formats: ['es'],
                fileName: () => 'index.js',
            },
            rollupOptions: {
                external: [
                    'react',
                    'react/jsx-runtime',
                    'react-dom',
                    'react-dom/client',
                    'tessellations',
                ],
            },
        },
    };
});
```

This keeps one configuration file and makes the distinction visible at the
point where library mode is enabled. A separate `vite.web.config.ts` would also
work, but it duplicates configuration ownership and would need to be added to
`draw/tsconfig.json` so `pnpm typecheck` checks it. CLI flags alone are not a
reliable solution because they can override scalar build options such as
`outDir`, but do not remove the configured `build.lib` object.

Vite 7.3.6 advertises a `vite build --app` flag. Testing it here with an output
directory under `/tmp` still produced a library-style `index.js` and no
`index.html`; the flag changed the builder selection but did not unset
`build.lib`. It should not be used as the implementation for this task.

## Workspace dependency

The web application imports runtime APIs from the workspace package
`tessellations`. The workspace link resolves to the repository root, whose
package exports point at `dist/src/index.js`. Because root `dist` is ignored and
is absent in a fresh checkout, a standalone web build needs the root library to
have been built first.

There are two reasonable contracts:

1. Keep `build:web` narrowly equivalent to the requested Vite build and expect
   callers or CI to run the root build first. This matches the direct wording
   of the task and the existing separation between package scripts.
2. Make it self-contained with
   `pnpm --filter tessellations build && vite build --mode web`. This is more
   convenient from `draw/`, and matches the root `draw` development script,
   which builds the root package before starting Vite.

The second option is recommended if `build:web` is intended as the command CI
or a hosting service invokes directly. Otherwise, the first option is the
smallest change and its prerequisite should be documented in contributor or
deployment configuration.

## Output and deployment behavior

With `outDir: 'dist-web'`, a successful build should contain
`draw/dist-web/index.html` plus hashed files under `draw/dist-web/assets/`.
Unlike the npm library build, it should not emit declarations or copy a public
`styles.css`; both CSS imports are expected to be collected into hashed web
assets.

Vite's default `base` is `/`, which generates root-relative asset URLs. That is
correct for a dedicated domain or root deployment. A site hosted below a path,
such as GitHub Pages at `/tessellations/`, needs an explicit base. If the same
artifact must work from arbitrary paths or when opened from disk, `base: './'`
is a better default. There is currently no deploy workflow or hosting config in
the repository that establishes which behavior is required.

## Verification

Implementation should be verified from a state where the root library has
been built:

```sh
pnpm run build
pnpm --filter tessellations-studio build:web
```

Then confirm:

* `draw/dist-web/index.html` exists and references built assets;
* the normal `draw/dist/index.js`, declarations, and `styles.css` are not
  modified by `build:web`;
* `pnpm --filter tessellations-studio build` still produces the publishable
  library with its current exports;
* `pnpm --filter tessellations-studio typecheck` passes; and
* serving `draw/dist-web` and opening it in a browser renders the Studio without
  missing assets or console errors.

`git diff --check` should cover the configuration, manifest, ignore, changelog,
and task-documentation edits.

## Open questions

1. **Where will the web artifact be hosted?** Keep Vite's default `base: '/'`
   for a root deployment; use a known subpath or `base: './'` for GitHub Pages,
   arbitrary subdirectories, or locally opened output.
    - `./`
2. **Should `build:web` build `tessellations` first?** A fresh checkout cannot
   resolve the workspace package's exported JavaScript until the root build has
   run. Including that prerequisite makes the script independently usable;
   omitting it keeps the script as a literal Vite-only build.
    - sure, it's fast
3. **Is `dist-web` the desired artifact directory name?** It is recommended
   because it clearly separates deployable application output from the
   publishable `draw/dist` directory. A hosting system may require another
   directory, but the two artifact types should remain separate.
    - sure
4. **Should this repository add a preview or deployment script later?** The
   requested build needs neither, but `vite preview --outDir dist-web` or a
   hosting workflow would make the artifact's deployment contract explicit.
    - no it's fine
