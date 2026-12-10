import type { FunctionComponent } from 'react';

import styles from '../StyleGuide.module.scss';
import { Block, Guidance, Section } from '../chrome/Section';
import { Specimen } from '../chrome/Specimen';

const ROWS = [
    { feature: 'Row grouping', community: false, enterprise: true, since: 'v18' },
    { feature: 'Sorting', community: true, enterprise: true, since: 'v1' },
    { feature: 'Pivoting', community: false, enterprise: true, since: 'v18' },
    { feature: 'CSV export', community: true, enterprise: true, since: 'v8' },
];

const Cells: FunctionComponent = () => (
    <>
        {ROWS.map((row) => (
            <tr key={row.feature}>
                <th scope="row" data-column="Feature">
                    {row.feature}
                </th>
                <td data-column="Community">{row.community ? 'Yes' : 'No'}</td>
                <td data-column="Enterprise">{row.enterprise ? 'Yes' : 'No'}</td>
                <td data-column="Since">{row.since}</td>
            </tr>
        ))}
    </>
);

const Header: FunctionComponent = () => (
    <thead>
        <tr>
            <th scope="col">Feature</th>
            <th scope="col">Community</th>
            <th scope="col">Enterprise</th>
            <th scope="col">Since</th>
        </tr>
    </thead>
);

/** Tables: the default treatment, column alignment, and the stacking mixin for narrow widths. */
export const Tables: FunctionComponent = () => (
    <Section
        id="tables"
        title="Tables"
        source={['elements/_table.scss', 'core/_mixins.scss']}
        lede={
            <p>
                Full width, left aligned, horizontal rules between rows and no zebra striping. There is no built-in
                horizontal scrolling, so a wide table needs a scroll container or the stacking mixin below.
            </p>
        }
    >
        <Block title="Default">
            <Specimen code={`<table>`}>
                <table>
                    <Header />
                    <tbody>
                        <Cells />
                    </tbody>
                </table>
            </Specimen>
        </Block>

        <Block
            title="Column alignment"
            note={
                <p>
                    Cells are left aligned. An <code>align</code> attribute of <code>center</code> or <code>right</code>{' '}
                    aligns the cell and pads it horizontally. Markdoc writes that attribute from a markdown
                    table&rsquo;s <code>:--:</code> and <code>--:</code> separators.
                </p>
            }
        >
            <Specimen
                code={`| Feature      | Since |
| ------------ | ----: |
| Row grouping |   v18 |`}
            >
                <table>
                    <thead>
                        <tr>
                            <th scope="col">Feature</th>
                            <th scope="col" align="right">
                                Since
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {ROWS.map((row) => (
                            <tr key={row.feature}>
                                <th scope="row">{row.feature}</th>
                                <td align="right">{row.since}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </Specimen>
        </Block>

        <Block
            title="Stacking on narrow widths"
            note={
                <p>
                    Collapses each row into a block and relabels every cell from its <code>data-column</code> attribute
                    - so cells must carry it, or they lose their meaning. It is the <code>stack-table()</code> mixin
                    rather than a global class, so a component stacks at its own breakpoint.
                </p>
            }
        >
            <Specimen
                label="Stacked"
                code={`<table class={styles.featureTable}>
    <tbody>
        <tr>
            <th scope="row" data-column="Feature">Row grouping</th>
            <td data-column="Community">No</td>
        </tr>
    </tbody>
</table>`}
            >
                <div className={styles.narrowDemo}>
                    <table className={styles.stackedTable}>
                        <Header />
                        <tbody>
                            <Cells />
                        </tbody>
                    </table>
                </div>
            </Specimen>

            <Specimen
                label="In the component's module"
                code={`@use 'design-system' as *;

$stack-below: 620px;

.featureTable {
    @media (max-width: $stack-below) {
        @include stack-table();
    }
}`}
            />
        </Block>

        <Block title="Usage">
            <Guidance
                dos={[
                    <>
                        Mark header cells with <code>&lt;th scope&gt;</code>.
                    </>,
                    <>
                        Wrap a wide table in a scrolling container with <code>tabindex=&quot;0&quot;</code>, so it can
                        be scrolled by keyboard.
                    </>,
                ]}
                donts={[
                    <>
                        Don&rsquo;t put <code>role=&quot;grid&quot;</code> on a static table.
                    </>,
                ]}
            />
        </Block>
    </Section>
);
