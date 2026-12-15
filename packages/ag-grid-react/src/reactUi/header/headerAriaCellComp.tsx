import { _setAriaColIndex } from 'ag-stack';
import React, { memo, useCallback, useState } from 'react';

import type { HeaderAriaCellCtrl } from 'ag-grid-community';

const HeaderAriaCellComp = ({ ctrl }: { ctrl: HeaderAriaCellCtrl }) => {
    const [text, setText] = useState('');

    const setRef = useCallback(
        (eGui: HTMLDivElement | null) => {
            ctrl.setComp(
                eGui
                    ? {
                          setText,
                          setColIndex: (ariaColIndex) => _setAriaColIndex(eGui, ariaColIndex),
                          setPosition: (left, right) => {
                              eGui.style.left = left;
                              eGui.style.right = right;
                          },
                      }
                    : null
            );
        },
        [ctrl]
    );

    return (
        <div ref={setRef} className="ag-header-aria-cell" role="columnheader">
            {text}
        </div>
    );
};

export default memo(HeaderAriaCellComp);
