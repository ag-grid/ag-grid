const quickStartReact = `
**1. Provide Modules**

Pass the \`AllCommunityModule\` to the \`AgGridProvider\` to access all Community features:

\`\`\`js
import { AllCommunityModule } from 'ag-grid-community';
import { AgGridProvider } from 'ag-grid-react';

const modules = [AllCommunityModule];

function App() {
    return (
        <AgGridProvider modules={modules}>
            {/* Your AgGridReact components go here */}
        </AgGridProvider>
    );
}
\`\`\`

<blockquote>
    <p>ℹ️ <b>Note:</b></p>
    <p>To minimise bundle size, only provide the modules you want to use. See the <a href="https://www.ag-grid.com/react-data-grid/modules/">Modules</a> page for more information.</p>
</blockquote>

**2. Import the React Data Grid**

\`\`\`js
// React Data Grid Component
import { AgGridReact } from 'ag-grid-react';
\`\`\`

**3. Define Rows and Columns**

\`\`\`js
const GridExample = () => {
    // Row Data: The data to be displayed.
    const [rowData, setRowData] = useState([
        { make: "Tesla", model: "Model Y", price: 64950, electric: true },
        { make: "Ford", model: "F-Series", price: 33850, electric: false },
        { make: "Toyota", model: "Corolla", price: 29600, electric: false },
    ]);

    // Column Definitions: Defines the columns to be displayed.
    const [colDefs, setColDefs] = useState([
        { field: "make" },
        { field: "model" },
        { field: "price" },
        { field: "electric" }
    ]);

    // ...
}
\`\`\`

**4. React Data Grid Component**

Return the \`AgGridReact\` component inside \`AgGridProvider\`, wrapped in a parent container \`div\` with a fixed height:

\`\`\`jsx
const modules = [AllCommunityModule];

return (
    <AgGridProvider modules={modules}>
        {/* Data Grid will fill the size of the parent container */}
        <div style={{ height: 500 }}>
            <AgGridReact
                rowData={rowData}
                columnDefs={colDefs}
            />
        </div>
    </AgGridProvider>
)
\`\`\`
`;

const quickStartAngular = `
**1. Register Modules**

Register the \`AllCommunityModule\` to access all Community features:

\`\`\`js
import { AllCommunityModule, ModuleRegistry } from 'ag-grid-community'; 

// Register all Community features
ModuleRegistry.registerModules([AllCommunityModule]);
\`\`\`

<blockquote>
    <p>ℹ️ <b>Note:</b></p>
    <p>To minimise bundle size, only register the modules you want to use. See the <a href="https://www.ag-grid.com/angular-data-grid/modules/">Modules</a> page for more information.</p>
</blockquote>

**2. Import the Angular Data Grid**

\`\`\`js
import { Component } from '@angular/core';

// Angular Data Grid Component
import { AgGridAngular } from 'ag-grid-angular'; 
// Column Definition Type Interface
import { ColDef } from 'ag-grid-community'; 
\`\`\`

**3. Define Rows and Columns**

\`\`\`js
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [AgGridAngular], // Add Angular Data Grid Component
  styleUrls: ['./app.component.css'],
  template: \`\`
})

export class AppComponent {
  // Row Data: The data to be displayed.
  rowData = [
    { make: "Tesla", model: "Model Y", price: 64950, electric: true },
    { make: "Ford", model: "F-Series", price: 33850, electric: false },
    { make: "Toyota", model: "Corolla", price: 29600, electric: false },
  ];

  // Column Definitions: Defines the columns to be displayed.
  colDefs: ColDef[] = [
    { field: "make" },
    { field: "model" },
    { field: "price" },
    { field: "electric" }
  ];
}
\`\`\`

**4. Create the Angular Data Grid Component**

\`\`\`js
template:
\`
<!-- The AG Grid component -->
<ag-grid-angular
  [rowData]="rowData"
  [columnDefs]="colDefs"
  style="height: 500px;" />
\`
\`\`\`
`;

const quickStartVue3 = `
**1. Register Modules**

Register the \`AllCommunityModule\` to access all Community features:

\`\`\`js
import { AllCommunityModule, ModuleRegistry } from 'ag-grid-community'; 

// Register all Community features
ModuleRegistry.registerModules([AllCommunityModule]);
\`\`\`

<blockquote>
    <p>ℹ️ <b>Note:</b></p>
    <p>To minimise bundle size, only register the modules you want to use. See the <a href="https://www.ag-grid.com/vue-data-grid/modules/">Modules</a> page for more information.</p>
</blockquote>

**2. Import the Vue Data Grid**

\`\`\`js
<template></template>

<script>
import { ref } from 'vue';
import { AgGridVue } from "ag-grid-vue3"; // Vue Data Grid Component

export default {
 name: "App",
 components: {
   AgGridVue, // Add Vue Data Grid component
 },
 setup() {},
};
</script>
\`\`\`

**3. Define Rows and Columns**

\`\`\`js
setup() {
 // Row Data: The data to be displayed.
 const rowData = ref([
   { make: "Tesla", model: "Model Y", price: 64950, electric: true },
   { make: "Ford", model: "F-Series", price: 33850, electric: false },
   { make: "Toyota", model: "Corolla", price: 29600, electric: false },
 ]);

 // Column Definitions: Defines the columns to be displayed.
 const colDefs = ref([
   { field: "make" },
   { field: "model" },
   { field: "price" },
   { field: "electric" }
 ]);

 return {
   rowData,
   colDefs,
 };
},
\`\`\`

**4. Vue Data Grid Component**

Rows and Columns are set as ag-grid-vue component attributes. Grid height is applied through the style attribute.

\`\`\`js
<template>
 <!-- The AG Grid component -->
 <ag-grid-vue
   :rowData="rowData"
   :columnDefs="colDefs"
   style="height: 500px"
 >
 </ag-grid-vue>
</template>
\`\`\`
`;

module.exports = {
    quickStartReact,
    quickStartAngular,
    quickStartVue3,
};
