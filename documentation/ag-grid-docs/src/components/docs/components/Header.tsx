import type { Framework } from '@ag-grid-types';
import { Icon } from '@ag-website-shared/components/icon/Icon';
import { MarkdownActions } from '@ag-website-shared/components/markdown-actions/MarkdownActions';
import { FrameworkSelectorInsideDocs } from '@components/framework-selector-inside-doc/FrameworkSelectorInsideDocs';
import { isFrameworkLandingHub } from '@constants';
import { getFrameworkDisplayText } from '@utils/framework';
import { useSyncFrameworkStoreState } from '@utils/hooks/useSyncFrameworkStoreState';
import { urlWithBaseUrl } from '@utils/urlWithBaseUrl';
import { urlWithPrefix } from '@utils/urlWithPrefix';
import type { FunctionComponent } from 'react';

import styles from './Header.module.scss';

interface Props {
    title: string;
    framework: Framework;
    isEnterprise?: boolean;
    suppressFrameworkHeader?: boolean;
    path: string;
    /** The frameworks the page's docs nav item is restricted to, from `getNavItemFrameworks`. */
    navItemFrameworks?: Framework[];
    /** The frameworks the page exists in, from its frontmatter. Omit for a page that exists in all of them. */
    pageFrameworks?: Framework[];
    version?: string;
    markdownHref?: string;
}

export const Header: FunctionComponent<Props> = ({
    title,
    framework,
    isEnterprise,
    suppressFrameworkHeader,
    path,
    navItemFrameworks,
    pageFrameworks,
    version,
    markdownHref,
}) => {
    // Update framework store so it is in sync with the page
    // Done here, because it's run on all docs pages
    useSyncFrameworkStoreState(framework);

    // The framework name doubles as every docs page's link back to the framework's landing hub.
    const frameworkName = `${getFrameworkDisplayText(framework)} Data Grid`;
    const hubUrl = isFrameworkLandingHub(framework) ? urlWithBaseUrl(`/${framework}-data-grid/`) : undefined;

    return (
        <header className={styles.docsPageHeader}>
            <div id="top" className={styles.docsPageTitle}>
                <div className={styles.pageTitleContainer}>
                    {/* The framework name must stay inside the h1 to count towards it for SEO. The version
                        must stay outside it, or it would read as part of the heading too — it only sits
                        beside the framework name because the h1 is `display: contents`, which lets the two
                        be laid out together from different parents. `data-page-title` is how the Algolia
                        indexer finds the page title within the heading. */}
                    <h1 className={styles.pageTitle}>
                        {!suppressFrameworkHeader && (
                            <span className={styles.headerFramework}>
                                {hubUrl ? (
                                    <a className={styles.headerFrameworkLink} href={hubUrl}>
                                        {frameworkName}
                                    </a>
                                ) : (
                                    frameworkName
                                )}
                            </span>
                        )}
                        <span className={styles.titleText} data-page-title>
                            {title}
                        </span>
                    </h1>

                    {version && <span className={styles.version}>{`Version ${version}`}</span>}

                    <div className={styles.headerActions}>
                        {markdownHref && <MarkdownActions markdownHref={markdownHref} framework={framework} />}
                        <div className={styles.frameworkSelectorSlot}>
                            <FrameworkSelectorInsideDocs
                                path={path}
                                currentFramework={framework}
                                navItemFrameworks={navItemFrameworks}
                                pageFrameworks={pageFrameworks}
                            />
                        </div>
                    </div>
                </div>

                {isEnterprise && (
                    <a
                        className={styles.enterpriseLabel}
                        href={urlWithPrefix({ url: './community-vs-enterprise', framework })}
                    >
                        Enterprise
                        <Icon name="enterprise" />
                    </a>
                )}
            </div>
        </header>
    );
};
