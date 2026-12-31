import { getPagePath } from '@components/docs/utils/filesData';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/** Read a `{% partial %}` file, resolved against the docs page that includes it, or `null` if missing */
export function readDocsPartial({ file, pageName }: { file: string; pageName: string }): string | null {
    try {
        return readFileSync(path.join(getPagePath({ pageName }), file)).toString();
    } catch {
        return null;
    }
}
