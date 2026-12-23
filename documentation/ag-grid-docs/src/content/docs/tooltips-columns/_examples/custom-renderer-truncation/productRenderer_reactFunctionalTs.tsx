import React, { useEffect, useRef } from 'react';

import type { CustomCellRendererProps } from 'ag-grid-react';

export default ({ data, value, setTooltipTruncationCheck }: CustomCellRendererProps) => {
    const eName = useRef<HTMLSpanElement>(null);

    useEffect(() => {
        setTooltipTruncationCheck(() => {
            const element = eName.current!;
            return element.scrollWidth > element.clientWidth;
        });
    }, [setTooltipTruncationCheck]);

    return (
        <div className="product">
            <span className="product-code">{data.code}</span>
            <span className="product-name" ref={eName}>
                {value}
            </span>
        </div>
    );
};
