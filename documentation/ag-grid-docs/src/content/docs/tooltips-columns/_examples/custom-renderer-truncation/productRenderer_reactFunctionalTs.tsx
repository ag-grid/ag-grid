import React, { Component, createRef } from 'react';

import type { CustomCellRendererProps } from 'ag-grid-react';

import type { StockItem } from './interfaces';

export default class ProductRenderer extends Component<CustomCellRendererProps<StockItem, string>> {
    private readonly label = createRef<HTMLSpanElement>();

    public isTextTruncated(): boolean | undefined {
        const label = this.label.current;
        return label ? label.scrollWidth > label.clientWidth : undefined;
    }

    public override render() {
        const { data, value } = this.props;
        return (
            <div className="product">
                <span className="product-code">{data?.code}</span>
                <span className="product-name" ref={this.label}>
                    {value}
                </span>
            </div>
        );
    }
}
