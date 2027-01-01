// Framework Code Snippets
const { quickStartReact, quickStartAngular, quickStartVue3 } = require('./readme-framework-content');

// README Files
const packageReadmeList = [
    // Framework Packages
    'packages/ag-grid-angular/README.md',
    'packages/ag-grid-angular/projects/ag-grid-angular/README.md',
    'packages/ag-grid-react/README.md',
    'packages/ag-grid-community/README.md',
    'packages/ag-grid-vue3/README.md',
    // Feature Modules
    'community-modules/locale/README.md',
    'community-modules/styles/README.md',
    // Internal dependency of ag-grid-community, published to npm with the Grid README
    'packages/ag-stack/README.md',
];

// Dependencies
const fs = require('fs');
const path = require('path');
const prettier = require('prettier');
const rootReadme = fs.readFileSync('./README.md').toString();
const libraries = ['ag-grid-community', 'ag-grid-enterprise'];

// The seed projects table names fixed projects, so it must not be rewritten for each package
// (e.g. "Webpack 5 - JavaScript" becoming "Webpack 5 - React").
const seedProjectsBlock = /<!-- START SEED PROJECTS -->[\s\S]*?<!-- END SEED PROJECTS -->/;
const seedProjectsPlaceholder = '<!-- SEED PROJECTS PLACEHOLDER -->';
// Each seed row is tagged `<!-- framework: x -->`. Framework packages only list the seeds for their framework.
const frameworkPackages = ['react', 'angular', 'vue'];
const seedProjectRow = /\s*<tr>\s*<!-- framework: (\w+) -->[\s\S]*?<\/tr>/g;

function titleCase(name) {
    return `${name.substring(0, 1).toLocaleUpperCase()}${name.substring(1)}`;
}

const getPackageName = (readme) => {
    const directoryName = path.dirname(readme).split('/').at(-1);
    if (!directoryName.includes('ag-grid')) {
        return `ag-grid-${directoryName}`;
    }

    return directoryName;
};

const updateContent = (readme) => {
    let newReadme = '';
    const packageName = getPackageName(readme);
    const isLibrary = libraries.includes(packageName);
    const framework = isLibrary ? 'javascript' : packageName.split('-').at(-1).replace('vue3', 'vue');
    const packageTitle = packageName
        .replaceAll('-', ' ')
        .replaceAll('ag grid', '')
        .split(' ')
        .map((s) => titleCase(s))
        .join(' ')
        .trim();

    // For Locale and Style README's, use the default rootReadme.
    if (readme.includes('community-modules/locale') || readme.includes('community-modules/styles')) {
        return rootReadme;
    }

    if (packageName === 'ag-grid-community' || readme.includes('packages/ag-stack')) {
        return rootReadme.replaceAll('./readme-assets/', '../../readme-assets/');
    }

    // Update Content
    const seedProjects = rootReadme.match(seedProjectsBlock)?.[0];
    newReadme = rootReadme
        .replace(seedProjectsBlock, seedProjectsPlaceholder)
        .replaceAll('https://www.ag-grid.com/javascript/', `https://www.ag-grid.com/${framework}/`)
        .replaceAll('/ag-grid-community', `/${packageName}`)
        .replaceAll('/javascript-data-grid/', `/${framework}-data-grid/`)
        .replaceAll('$ npm install --save ag-grid-community', `$ npm install --save ${packageName}`)
        .replaceAll('./readme-assets/', '../../readme-assets/')
        .replaceAll('?utm_source=ag-grid-readme', `?utm_source=ag-grid-${packageTitle.toLowerCase()}-readme`)
        .replaceAll('JavaScript', `${packageTitle}`)
        .replaceAll(' a Angular', ' an Angular')
        .replace(seedProjectsPlaceholder, () => seedProjects ?? '');

    // Only list the seed projects for this framework
    if (frameworkPackages.includes(framework)) {
        newReadme = newReadme.replace(seedProjectRow, (row, rowFramework) => (rowFramework === framework ? row : ''));
    }

    // Update Main Description
    newReadme = updateMainDescription(newReadme, packageTitle);

    // Update Quick Start Desc
    newReadme = updateQuickStartDescription(newReadme, packageTitle);

    // Update Setup for Frameworks
    newReadme = updateSetup(newReadme, packageTitle);

    return newReadme;
};

const updateMainDescription = (content, packageTitle) => {
    const newContent = `\t<p>AG Grid is a <strong>fully-featured</strong> and <strong>highly customizable</strong> ${packageTitle} Data Grid. It delivers <strong>outstanding performance</strong>, and has <strong>no third-party dependencies</strong>.</p>\t`;

    // Define the start and end markers
    const startMarker = '<!-- START MAIN DESCRIPTION -->';
    const endMarker = '<!-- END MAIN DESCRIPTION -->';

    // Construct the new content to be inserted
    const newSection = `${startMarker}\n${newContent}\n${endMarker}`;

    // Use regular expressions to find and replace the content between the markers
    const regex = new RegExp(`${startMarker}[\\s\\S]*?${endMarker}`, 'g');
    return content.replace(regex, newSection);
};

const updateQuickStartDescription = (content, packageTitle) => {
    let newContent;
    const normalizedTitle = packageTitle.trim().toLowerCase();
    switch (normalizedTitle) {
        case 'react':
        case 'angular':
        case 'vue3':
            newContent =
                'AG Grid is easy to set up - all you need to do is provide your data and define your column structure.';
            break;
        default:
            return content;
    }

    // Define the start and end markers
    const startMarker = '<!-- START QUICK START DESCRIPTION -->';
    const endMarker = '<!-- END QUICK START DESCRIPTION -->';

    // Construct the new content to be inserted
    const newSection = `${startMarker}\n${newContent}\n${endMarker}`;

    // Use regular expressions to find and replace the content between the markers
    const regex = new RegExp(`${startMarker}[\\s\\S]*?${endMarker}`, 'g');
    return content.replace(regex, newSection);
};

const updateSetup = (content, packageTitle) => {
    let newContent;
    const normalizedTitle = packageTitle.trim().toLowerCase();
    switch (normalizedTitle) {
        case 'react':
            newContent = quickStartReact;
            break;
        case 'angular':
            newContent = quickStartAngular;
            break;
        case 'vue3':
            newContent = quickStartVue3;
            break;
        default:
            return content;
    }

    // Define the start and end markers
    const startMarker = '<!-- START SETUP -->';
    const endMarker = '<!-- END SETUP -->';

    // Construct the new content to be inserted
    const newSection = `${startMarker}\n${newContent}\n${endMarker}`;

    // Use regular expressions to find and replace the content between the markers
    const regex = new RegExp(`${startMarker}[\\s\\S]*?${endMarker}`, 'g');
    return content.replace(regex, newSection);
};

// Matches the `*.md` options resolved from `.prettierrc`, without loading its import-sort and astro plugins.
const prettierOptions = { parser: 'markdown', printWidth: 120, tabWidth: 4, singleQuote: true, trailingComma: 'es5' };

const checkOnly = process.argv.includes('--check');

async function syncReadme(readme) {
    const expected = await prettier.format(updateContent(readme), prettierOptions);
    if (!checkOnly) {
        fs.writeFileSync(readme, expected);
        return true;
    }
    return fs.readFileSync(readme, 'utf8').replaceAll('\r\n', '\n') === expected;
}

Promise.all(packageReadmeList.map(syncReadme))
    .then((results) => {
        const outOfDate = packageReadmeList.filter((_, i) => !results[i]);
        if (outOfDate.length > 0) {
            console.error(
                `These READMEs are out of date with the root README.md:\n${outOfDate.map((r) => `  ${r}`).join('\n')}\nRun \`node scripts/readme/sync-readme.js\` (or \`yarn nx run all:sync-readmes\`) and commit the result.`
            );
            process.exitCode = 1;
        }
    })
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    });
