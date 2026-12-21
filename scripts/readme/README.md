# README.md Sync Script

Generates the package READMEs from the root `README.md`, which is the source of truth. Edit the root README (or the
framework Quick Starts in `readme-framework-content.js`), then regenerate the copies.

## Generated Files

| File                                                          | Content                                                               |
| ------------------------------------------------------------- | --------------------------------------------------------------------- |
| `packages/ag-grid-community/README.md`                        | Root README with asset paths rewritten                                |
| `packages/ag-stack/README.md`                                 | Root README with asset paths rewritten                                |
| `community-modules/locale/README.md`                          | Root README, verbatim                                                 |
| `community-modules/styles/README.md`                          | Root README, verbatim                                                 |
| `packages/ag-grid-react/README.md`                            | Root README with React URLs, Quick Start and seed projects            |
| `packages/ag-grid-angular/README.md`                          | Root README with Angular URLs, Quick Start and seed projects          |
| `packages/ag-grid-angular/projects/ag-grid-angular/README.md` | Root README with Angular URLs, Quick Start and seed projects (on npm) |
| `packages/ag-grid-vue3/README.md`                             | Root README with Vue URLs, Quick Start and seed projects              |

`packages/ag-grid-enterprise/README.md` is not generated. It is a short, hand-written page about the Enterprise
package, so that the npm page for `ag-grid-enterprise` does not repeat the whole Community README.

## Running The Script

From the root folder of the project, regenerate the copies:

`node ./scripts/readme/sync-readme.js` (or `yarn nx run all:sync-readmes`)

Check that the committed copies match the root README without writing anything:

`node ./scripts/readme/sync-readme.js --check` (or `yarn nx run all:lint:readmes`)

The check runs as part of `yarn nx lint`, so CI fails when a copy is out of date.
