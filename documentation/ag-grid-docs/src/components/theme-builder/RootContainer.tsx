import { ImportExportButton } from '@ag-website-shared/components/theme-builder/ImportExportButton';
import { renderThemeCodeSample } from '@ag-website-shared/components/theme-builder/themeImport';
import { useRenderedTheme, useRenderedThemeInfo } from '@ag-website-shared/theming/rendered-theme';
import styled from '@emotion/styled';
import { useMemo } from 'react';

import { EditorPanel } from './EditorPanel';
import { GridPreview } from './GridPreview';
import { PresetSelector } from './PresetSelector';
import { useGridBaseTheme } from './baseTheme';
import { renderChartThemeCode, useChartTheme } from './chartTheme';
import { validateGridThemeCode } from './gridThemeImport';

const IMPORT_PLACEHOLDER = 'Paste your theme code here:\n\nconst myTheme = themeQuartz.withParams({...});';

export const RootContainer = () => {
    const renderedTheme = useRenderedTheme();
    const renderedThemeInfo = useRenderedThemeInfo();
    const chartTheme = useChartTheme();
    const baseTheme = useGridBaseTheme();
    const exportCode = useMemo(
        () => `${renderThemeCodeSample(renderedThemeInfo, baseTheme.code)}\n${renderChartThemeCode(chartTheme)}`,
        [renderedThemeInfo, baseTheme, chartTheme]
    );

    return (
        <Container>
            <Menu className={renderedTheme._getParamsClassName()}>
                <EditorScroller>
                    <EditorPanel />
                </EditorScroller>
                <MenuBottom>
                    <ImportExportButton
                        allowedPlacements={['right-end']}
                        dialogProps={{
                            downloadFileName: 'ag-grid-theme-builder.js',
                            exportCode,
                            validateImport: validateGridThemeCode,
                            importPlaceholder: IMPORT_PLACEHOLDER,
                        }}
                    />
                </MenuBottom>
            </Menu>
            <Main>
                <PresetSelector />
                <GridPreview />
            </Main>
        </Container>
    );
};

const Container = styled('div')`
    --layout-site-header-height: 120px;

    width: 100%;
    height: calc(100vh - var(--layout-site-header-height) - 32px);
    min-height: 600px;
    margin-top: 16px;
    display: flex;
    user-select: none;
    cursor: default;

    font-family: -apple-system, BlinkMacSystemFont, 'IBM Plex Sans', sans-serif;

    .tooltip {
        max-width: 400px;
    }

    @media screen and (max-width: 799px) {
        display: none;
    }

    @media (min-width: 1052px) {
        --layout-site-header-height: 64px;
    }
`;

const EditorScroller = styled('div')`
    position: absolute;
    inset: 0 0 48px 0;
    overflow-y: auto;
    z-index: 0; // z-index:0 prevents a Safari rendering bug where scrollbars appear over tooltips
`;

const Menu = styled('div')`
    min-width: 300px;
    flex: 0;
    position: relative;
`;

const MenuBottom = styled('div')`
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    justify-content: space-between;
    padding-right: 24px;

    &:after {
        content: '';
        display: block;
        position: absolute;
        left: 0;
        right: 0;
        top: 0;
        height: 12px;
        margin-top: -12px;
        background: linear-gradient(180deg, rgba(255, 255, 255, 0) 0%, var(--color-bg-primary) 100%);
    }
`;

const Main = styled('div')`
    flex-grow: 1;
    min-width: 0;
    grid-area: main;
    padding-left: 10px;
    flex: 1;
    display: flex;
    flex-direction: column;
    position: relative;
    gap: 20px;
`;
