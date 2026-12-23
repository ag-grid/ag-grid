import React, { useEffect, useRef } from 'react';

import type { CustomCellRendererProps } from 'ag-grid-react';

import type { StockItem } from './interfaces';

export default ({ data, value, setTooltipTruncationCheck }: CustomCellRendererProps<StockItem, string>) => {
    const label = useRef<HTMLSpanElement>(null);

    useEffect(() => {
        setTooltipTruncationCheck(() => {
            const element = label.current;
            return element ? element.scrollWidth > element.clientWidth : undefined;
        });
    }, [setTooltipTruncationCheck]);

    return (
        <div className="product">
            <span className="product-code">{data?.code}</span>
            <span className="product-name" ref={label}>
                {value}
            </span>
        </div>
    );
};
