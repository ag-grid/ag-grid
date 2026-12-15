import React, { memo, useEffect, useRef } from 'react';

import type { CustomCellEditorProps } from 'ag-grid-react';

export default memo(({ value, onValueChange, stopEditing }: CustomCellEditorProps) => {
    const isHappy = (value: string) => value === 'Happy';

    const refContainer = useRef<HTMLDivElement>(null);

    const checkAndToggleMoodIfLeftRight = (event: any) => {
        if (['ArrowLeft', 'ArrowRight'].indexOf(event.key) > -1) {
            const isLeft = event.key === 'ArrowLeft';
            onValueChange(isLeft ? 'Happy' : 'Sad');
            event.stopPropagation();
        }
    };

    useEffect(() => {
        refContainer.current?.focus();
    }, []);

    useEffect(() => {
        window.addEventListener('keydown', checkAndToggleMoodIfLeftRight);

        return () => {
            window.removeEventListener('keydown', checkAndToggleMoodIfLeftRight);
        };
    }, [checkAndToggleMoodIfLeftRight]);

    const onClick = (happy: boolean) => {
        onValueChange(happy ? 'Happy' : 'Sad');
        stopEditing();
    };

    const happyClass = isHappy(value) ? 'selected' : 'default';
    const sadClass = !isHappy(value) ? 'selected' : 'default';

    return (
        <div
            ref={refContainer}
            className={'mood'}
            tabIndex={0} // important - without this the key presses wont be caught
        >
            <img
                src="https://www.ag-grid.com/example-assets/smileys/happy.png"
                onClick={() => onClick(true)}
                className={happyClass}
            />
            <img
                src="https://www.ag-grid.com/example-assets/smileys/sad.png"
                onClick={() => onClick(false)}
                className={sadClass}
            />
        </div>
    );
});
