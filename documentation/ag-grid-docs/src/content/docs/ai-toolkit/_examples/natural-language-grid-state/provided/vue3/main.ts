import { createApp, defineComponent, ref } from 'vue';

import type { GridApi } from 'ag-grid-community';
import { ModuleRegistry, createGrid, enableDevValidations } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';

import { callChatGPT } from './chatgptApi';
import { type IOlympicData, gridOptions } from './gridOptions';
import './styles.css';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([AllEnterpriseModule]);

interface ChatMessage {
    prompt: string;
    explanation: string;
}

interface Notice {
    text: string;
    isWarning: boolean;
}

const App = defineComponent({
    setup() {
        const gridApi = ref<GridApi | null>(null);
        const naturalLanguageInput = ref('');
        const chatMessage = ref<ChatMessage | null>(null);
        const notice = ref<Notice | null>(null);
        const processingStatus = ref('');
        const currentState = ref('');
        const isProcessing = ref(false);

        const processRequest = async (event?: Event) => {
            event?.preventDefault();

            const userRequest = naturalLanguageInput.value.trim();

            if (!userRequest) {
                notice.value = { text: 'Please enter a request', isWarning: true };
                return;
            }

            if (!gridApi.value) {
                notice.value = { text: 'Grid not initialized', isWarning: true };
                return;
            }

            isProcessing.value = true;
            processingStatus.value = '<code class="process">Processing request with ChatGPT <b>⧖</b></code>';
            chatMessage.value = null;
            notice.value = null;

            const currentGridState = gridApi.value.getState();

            try {
                const response = await callChatGPT(userRequest, currentGridState, gridApi.value);

                if (response.gridState && Object.keys(response.gridState).length > 0) {
                    gridApi.value.setState(response.gridState, response.propertiesToIgnore);
                }

                processingStatus.value = '<code class="success">Request processed successfully! <b>✓</b></code>';
                chatMessage.value = { prompt: userRequest, explanation: response.explanation };

                naturalLanguageInput.value = '';
            } catch (error) {
                processingStatus.value = '<code class="error">Error processing request <b>✗</b></code>';
                notice.value = {
                    text: `Error: ${error instanceof Error ? error.message : String(error)}`,
                    isWarning: false,
                };
            } finally {
                isProcessing.value = false;
            }
        };

        const getCurrentState = () => {
            if (gridApi.value) {
                currentState.value = JSON.stringify(gridApi.value.getState(), null, 2);
            }
        };

        const resetGrid = () => {
            if (gridApi.value) {
                gridApi.value.setState({
                    columnVisibility: { hiddenColIds: [] },
                    columnPinning: { leftColIds: [], rightColIds: [] },
                    sort: { sortModel: [] },
                    filter: { filterModel: {} },
                    rowGroup: { groupColIds: [] },
                    pagination: { page: 0, pageSize: 20 },
                });

                chatMessage.value = null;
                notice.value = null;
                processingStatus.value = '';
                currentState.value = '';
            }
        };

        const initializeGrid = () => {
            const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
            gridApi.value = createGrid(gridDiv, gridOptions);

            fetch('https://www.ag-grid.com/example-assets/olympic-winners.json')
                .then((response) => response.json())
                .then((data: IOlympicData[]) => {
                    if (gridApi.value) {
                        gridApi.value.setGridOption('rowData', data);
                    }
                });
        };

        return {
            naturalLanguageInput,
            chatMessage,
            notice,
            processingStatus,
            currentState,
            isProcessing,
            processRequest,
            getCurrentState,
            resetGrid,
            initializeGrid,
        };
    },
    template: `
        <div class="example-wrapper">
            <div class="example-controls">
                <div class="request-container">
                    <form class="input-group" @submit.prevent="processRequest">
                        <input
                            type="text"
                            v-model="naturalLanguageInput"
                            :disabled="isProcessing"
                            placeholder="Your prompt e.g. 'hide age column'"
                        />
                        <button type="submit" :disabled="isProcessing">→</button>
                    </form>
                    <div id="processingStatus" v-html="processingStatus"></div>
                    <div class="controls-row">
                        <button @click="resetGrid">Reset Grid</button>
                    </div>
                </div>

                <div class="response-container">
                    <div id="aiResponse" v-if="chatMessage">
                        <i class="prompt">Prompt</i>
                        <p class="msg prompt">{{ chatMessage.prompt }}</p>
                        <i class="response">Response</i>
                        <p class="msg response">{{ chatMessage.explanation }}</p>
                    </div>
                    <div id="aiResponse" v-else-if="notice">
                        <p :style="notice.isWarning ? { color: 'red' } : undefined">{{ notice.text }}</p>
                    </div>
                    <div id="currentState" v-if="currentState">
                        <h4>Current Grid State:</h4>
                        <pre>{{ currentState }}</pre>
                    </div>
                </div>
            </div>

            <div id="myGrid"></div>
        </div>
    `,
    mounted() {
        this.initializeGrid();
    },
});

createApp(App).mount('#app');
