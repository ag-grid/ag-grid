---
targets: ['*']
description: 'Working with examples in AG Grid documentation'
globs: ['documentation/**/_examples/**/*']
---

# Examples Guide

This guide covers working with examples in the AG Grid documentation.

## Overview

Examples demonstrate AG Grid features in the documentation. They are automatically transformed from vanilla TypeScript into React, Angular, and Vue variants.

## Example Structure

Examples are located in `_examples/` directories within documentation:

```
documentation/ag-grid-docs/src/content/docs/feature-name/
├── index.mdoc           # Documentation page
└── _examples/
    └── example-name/
        ├── main.ts          # Main example code
        ├── index.html       # HTML template
        ├── example.spec.ts  # Playwright test (required — see below)
        ├── styles.css       # Optional — example-specific styles
        └── data.ts          # Optional data file
```

## Framework Compatibility

All public documentation examples MUST work across all frameworks:

- Vanilla JavaScript/TypeScript
- React
- Angular
- Vue 3

### Writing Framework-Compatible Examples

- Use `document.getElementById('myGrid')` or `document.querySelector('#myGrid')` for grid container references
- Store options in top-level variables
- Keep event handlers as simple function calls
- Avoid complex DOM manipulation
- No external library dependencies
- Use `Math.random()` for random data. The generator replaces it with the seeded `window.agRandom()` so tests see stable data; don't call `window.agRandom()` yourself

### Putting data into HTML

Users copy examples into their own apps, so an example must never insert row data, user input or model output as HTML. **Markup can be a string; data never is.**

- Write the structure as a string with no data in it, mark each slot with `data-ref`, then fill the slots through DOM properties: `textContent` for text, and `value`, `src` or `href` for attributes. For one or two elements, `document.createElement` is fine instead.

    ```ts
    eGui.innerHTML = `<span data-ref="eName" class="title"></span>`;
    eGui.querySelector('[data-ref="eName"]')!.textContent = params.data.name;
    ```

- Don't interpolate data into an `innerHTML` string, even escaped. In React, Angular and Vue, bind data as text (`{value}`, `{{ value }}`), never through `dangerouslySetInnerHTML`, `[innerHTML]` or `v-html`.
- Only an API that takes an HTML string, such as the master-detail `template` or a sparkline tooltip `renderer`, may build markup with data. Escape each value there with a local `escapeHtml` helper:

    ```ts
    function escapeHtml(value: unknown): string {
        return String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
    }
    ```

### Hand-authored `provided/` framework variants

Examples are generated from `main.ts` by `generate-examples` — this is the default and strongly
preferred path. A single `main.ts` yields all framework variants automatically, so there is
nothing to keep in sync.

Hand-authored `provided/` variants are a **last resort**, used only when an example cannot be
generated cleanly (e.g. it needs framework-specific idioms the generator can't express). Do **not** add a
`provided/` folder to work around a fixable generation issue — first try to make `main.ts`
generate correctly. Prefer deleting a `provided/` variant and reverting to pure generation if a
later change makes generation viable.

```
_examples/example-name/
├── main.ts                              # vanilla source (generation input)
└── provided/                            # last resort — only when generation can't express it
    ├── reactFunctionalTs/index.tsx
    ├── angular/app.component.ts
    └── vue3/main.ts
```

When a `provided/` folder **does** exist, its files are **not** overwritten by
`generate-examples` — they are the source of truth for their framework. So when you change
`main.ts` (modules, `columnDefs`, grid options, handlers, or the HTML controls), you **must**
make the equivalent change in every `provided/` variant so all frameworks stay consistent. Search
for a `provided/` folder before considering an example edit complete. Watch for per-framework
shape differences:

- **React** — `columnDefs` is typed React state (e.g. `useState<(ColDef | ColGroupDef)[]>`); grid
  options are JSX props; modules are passed via `AgGridProvider modules={...}` (no
  `ModuleRegistry`). Do not add a `useFetchJson.tsx`: the generator writes its own for any React
  variant that uses the hook, replacing a local copy, and adds the import if it is missing.
- **All frameworks** — use the shared row types (`IOlympicData` and the others in
  `src/types/index.d.ts`) and `useFetchJson` as globals, as `main.ts` does. Don't import them from
  `./interfaces` or `./useFetchJson`: those files only exist in the generated output, where the
  generator adds the imports.
- **Angular** — `columnDefs` is a typed class field; grid options are template bindings
  (`[option]="..."`); modules via `ModuleRegistry.registerModules`.
- **Vue** — `columnDefs` is a typed `ref`; grid options are template bindings (`:option="..."`);
  modules via `ModuleRegistry.registerModules`. Note comments inside the `template:` string are
  in a template literal, but `setup()` body comments are ordinary code — don't escape backticks
  there. Wrap options-API components in `defineComponent` and declare `params` as a typed prop:
  `params: { type: Object as PropType<ICellRendererParams<IOlympicData>>, required: true }`.

After editing, type-check the example (see [Validation](#validation)) and run
`yarn nx format --sort-root-tsconfig-paths=false`.

## Deleting or renaming an example

Grep the whole docs tree for references first, not just the parent page. Examples may be referenced from elsewhere, and an orphaned reference fails the build:

```bash
grep -r 'name="example-name"' documentation/ag-grid-docs/src/content/docs/ --include='*.mdoc'
```

Examples are referenced through the `{% gridExampleRunner %}` tag, so its `name` attribute is what to search for.

## Validation

Examples are type-checked with `strict`, at two levels. Run both after adding or changing an
example:

- `validate-examples` checks every example source file and `provided/` variant. `./checks.sh` and
  CI run it.
- `test:validate-generated-examples` regenerates the examples and checks the TypeScript, React,
  Angular and Vue variants users get in the code viewer, Plunker and CodeSandbox. CI runs it as part
  of the docs `test` target. Pass example paths, a page path or example names to check only those.

Neither checks Angular or Vue templates, which are strings to TypeScript: run the example in those
frameworks (its `example.spec.ts` does) to catch a broken binding or handler call.

Fix a type error at its source, with the grid's types, rather than with `as any` or `@ts-ignore`.
An error that appears only in a generated variant usually needs a generator fix.

```bash
# Type-check example sources and provided variants
yarn nx validate-examples ag-grid-docs

# Type-check the generated framework variants of one example (omit the path to check all)
yarn nx run ag-grid-docs:test:validate-generated-examples docs/<page>/_examples/<example>

# Generate framework variants
yarn nx generate-examples ag-grid-docs

# Run Playwright E2E tests for one example (a bare name also runs same-named examples on other pages)
./docs-e2e.sh "docs/<page>/_examples/<example>/"

# Run a specific test by name
./docs-e2e.sh "docs/<page>/_examples/<example>/" --grep "test name"

# Run one CI shard's framework
./docs-e2e.sh "docs/<page>/_examples/<example>/" --framework reactFunctionalTs
```

## HTML Container Patterns

The docs site renders examples in an iframe with a fixed height. The grid must fill the available space or it collapses to zero height.

### Simple grid (no buttons or controls)

Use a single div with `height: 100%`:

```html
<div id="myGrid" style="height: 100%"></div>
```

### Grid with buttons or controls

Put the controls in `.example-controls`, one `.controls-row` per line of controls, and wrap them and the grid in `.example-wrapper`:

```html
<div class="example-wrapper">
    <div class="example-controls">
        <div class="controls-row">
            <button onclick="onDoSomething()">Do Something</button>
        </div>
    </div>

    <div id="myGrid"></div>
</div>
```

The shared example stylesheet, linked into every example, styles these classes. The controls keep their natural height at the top, the grid fills the rest, and the gap between them is standard. A layout like this needs no `styles.css`. Don't add:

- a wrapper div around the grid, such as `.grid-wrapper`, or layout CSS for `.example-wrapper` or `#myGrid`
- inline spacing between the controls and the grid
- a font override, such as `font-family: Verdana`
- a width for a text input in the controls: the shared stylesheet makes them 200px. If an input needs another width, give it a class and size that.

### Grid that sets its own height

When the grid sizes itself to its rows (`domLayout: 'autoHeight'` or `'print'`), add `example-wrapper--auto-height`. The wrapper then takes its content's height instead of holding the grid at the iframe's height, and the controls keep their gap:

```html
<div class="example-wrapper example-wrapper--auto-height">
    <div class="example-controls">...</div>
    <div id="myGrid"></div>
</div>
```

### Grids side by side

Add `example-wrapper--row` to the root and make each column its own `.example-wrapper`, so each column stacks its controls above its grid. The row doesn't size its columns, so give them a width in `styles.css`, such as `flex: 1 1 auto; min-width: 0`:

```html
<div class="example-wrapper example-wrapper--row">
    <div class="grid-col example-wrapper">
        <div class="example-controls">...</div>
        <div id="eLeftGrid"></div>
    </div>
    <div class="grid-col example-wrapper">
        <div class="example-controls">...</div>
        <div id="eRightGrid"></div>
    </div>
</div>
```

## Example Spec File (Required)

Every example **must** have an `example.spec.ts` file — without it, the build fails.

What that spec must contain, and when the placeholder is acceptable, is in [`docs-example-specs.md`](docs-example-specs.md), which loads alongside this guide for every example file.

## Best Practices

1. Keep examples focused on a single feature
2. Use realistic but minimal data
3. Keep comments to a minimum — only annotate code when the comment genuinely adds value (a non-obvious concept or gotcha); do not narrate what the code plainly does
4. Test in dev server across all frameworks
