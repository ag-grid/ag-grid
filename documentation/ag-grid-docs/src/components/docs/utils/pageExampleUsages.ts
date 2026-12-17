import type { Framework } from '@ag-grid-types';
import { listMarkdocExamples } from '@ag-website-shared/markdoc/renderMarkdocToMarkdown';
import { getSupportedFrameworks } from '@components/docs/utils/filesData';
import { getGeneratedContents } from '@components/example-generator';
import { type ExampleUsage, getExampleUsage, getUsagesToShow } from '@components/example-runner/utils/exampleUsage';
import { getExampleViewerFiles } from '@components/example-runner/utils/exampleViewerFiles';
import { resolveInternalFramework } from '@components/example-runner/utils/resolveInternalFramework';
import { getIsDev } from '@utils/env';
import { getInternalFramework } from '@utils/framework';
import { readDocsPartial } from '@utils/markdoc/readDocsPartial';
import { getEntry } from 'astro:content';

import markdocConfig from '../../../../markdoc.config';

type PageExampleUsages = Map<string, ExampleUsage>;

type UsagesCache = Map<string, Promise<PageExampleUsages>>;

// One per request in dev, so an edited example shows on reload
const buildCache: UsagesCache = new Map();
const requestCaches = new WeakMap<object, UsagesCache>();

/**
 * The usage line each example on a docs page shows for a framework, keyed by example name. See
 * `getUsagesToShow` for which examples show one. `request` is any object unique to the request
 * rendering the page, such as `Astro.locals`.
 */
export function getPageExampleUsages({
    pageName,
    framework,
    request,
}: {
    pageName: string;
    framework: Framework;
    request: object;
}): Promise<PageExampleUsages> {
    let cache = buildCache;
    if (getIsDev()) {
        cache = requestCaches.get(request) ?? new Map();
        requestCaches.set(request, cache);
    }

    const key = `${framework}/${pageName}`;
    let usages = cache.get(key);
    if (!usages) {
        usages = loadPageExampleUsages({ pageName, framework });
        cache.set(key, usages);
    }
    return usages;
}

async function loadPageExampleUsages({
    pageName,
    framework,
}: {
    pageName: string;
    framework: Framework;
}): Promise<PageExampleUsages> {
    const page = await getEntry('docs', pageName);
    if (!page?.body) {
        return new Map();
    }

    const examples = listMarkdocExamples({
        body: page.body,
        framework,
        pageName,
        variables: { migrationVersion: page.data.migrationVersion },
        markdocConfig,
        readPartial: readDocsPartial,
    }).filter(({ tag }) => tag === 'gridExampleRunner');

    const usages = await Promise.all(
        examples.map(async ({ attributes }) => ({
            name: attributes.name as string,
            usage: await loadExampleUsage({
                pageName,
                framework,
                exampleName: attributes.name,
                typescriptOnly: attributes.typescriptOnly,
            }),
        }))
    );
    return getUsagesToShow(usages);
}

/** Read the usage from the main file the page embeds for the example, picked as `DocsExampleRunner` picks it */
async function loadExampleUsage({
    pageName,
    framework,
    exampleName,
    typescriptOnly,
}: {
    pageName: string;
    framework: Framework;
    exampleName: string;
    typescriptOnly?: boolean;
}): Promise<ExampleUsage | undefined> {
    const supportedFrameworks = await getSupportedFrameworks({ pageName, exampleName });
    const { internalFramework } = resolveInternalFramework({
        docsInternalFramework: getInternalFramework({ framework, useTypescript: true }),
        supportedFrameworks: Array.from(supportedFrameworks || []),
        typescriptOnly,
    });

    try {
        const contents = await getGeneratedContents({
            type: 'docs',
            framework: internalFramework,
            pageName,
            exampleName,
        });
        const { files, mainFileName } = getExampleViewerFiles(contents, internalFramework);
        const code = files[mainFileName];
        return code === undefined ? undefined : getExampleUsage({ code, fileName: mainFileName, internalFramework });
    } catch {
        // Not generated, e.g. outside QUICK_BUILD_PAGES
        return undefined;
    }
}
