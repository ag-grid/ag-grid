import React from 'react';

import type { CustomCellRendererProps } from 'ag-grid-react';

export default (props: CustomCellRendererProps) => <div style={{ whiteSpace: 'pre-line' }}>{props.value}</div>;
