<template>
    <ag-grid-vue
        :columnDefs="colDefs"
        :rowData="rowData"
        style="width: 100%; height: 500px"
        class="ag-theme-quartz"
        theme="legacy"
    />
</template>

<script lang="ts" setup>
import { ref } from 'vue';

import type { ColDef } from 'ag-grid-community';
import { AgGridVue } from 'ag-grid-vue3';

// JSON.parse keeps `__proto__` as the row's own key, so the row itself has no `price`.
const rowData = ref<any[]>(JSON.parse('[{ "name": "row", "__proto__": { "price": 99 } }]'));

const colDefs = ref<ColDef[]>([
    { field: 'name' },
    { colId: 'price', valueGetter: (params) => params.data.price ?? 'none' },
    {
        colId: 'ownProtoKey',
        valueGetter: (params) => Object.prototype.hasOwnProperty.call(params.data, '__proto__'),
    },
]);
</script>
