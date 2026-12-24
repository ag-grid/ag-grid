# AG Grid Enterprise

`ag-grid-enterprise` adds the Enterprise features of [AG Grid](https://www.ag-grid.com/), such as Row Grouping, Pivoting, Integrated Charts, Excel Export and the Server-Side Row Model, to `ag-grid-community`.

See [www.ag-grid.com](https://www.ag-grid.com/) for an overview and full documentation, and the [Community vs Enterprise](https://www.ag-grid.com/javascript-data-grid/community-vs-enterprise/) page for a feature comparison.

## Installation

```sh
$ npm install --save ag-grid-community ag-grid-enterprise
```

Register the Enterprise modules and set your licence key:

```js
import { ModuleRegistry } from 'ag-grid-community';
import { AllEnterpriseModule, LicenseManager } from 'ag-grid-enterprise';

ModuleRegistry.registerModules([AllEnterpriseModule]);

LicenseManager.setLicenseKey('your licence key');
```

See [Installing Your Licence Key](https://www.ag-grid.com/javascript-data-grid/license-install/) for details. You can try AG Grid Enterprise locally without a licence key.

## Getting Started

Framework-specific Getting Started guides:

[JavaScript](https://www.ag-grid.com/javascript-data-grid/getting-started/) | [React](https://www.ag-grid.com/react-data-grid/getting-started/) | [Angular](https://www.ag-grid.com/angular-data-grid/getting-started/) | [Vue](https://www.ag-grid.com/vue-data-grid/getting-started/)

## License

`ag-grid-enterprise` is not free software. It is covered by copyright, and using it requires a commercial licence. See the [AG Grid Enterprise EULA](https://www.ag-grid.com/eula/commercial/) for more information.

## Support

AG Grid Enterprise customers, including those evaluating it with a trial licence, can report bugs and raise feature requests through our [Support Portal](https://ag-grid.zendesk.com/hc/en-us).
