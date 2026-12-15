import React, { memo, useEffect, useRef, useState } from 'react';

import type { CustomCellEditorProps } from 'ag-grid-react';

export default memo(({ value, onValueChange, stopEditing }: CustomCellEditorProps) => {
    const isHappy = (value: string) => value === 'Happy';

    const [ready, setReady] = useState(false);
    const refHappy = useRef<HTMLImageElement>(null);
    const refSad = useRef<HTMLImageElement>(null);

    const checkAndToggleMoodIfLeftRight = (event: any) => {
        if (ready) {
            if (['ArrowLeft', 'ArrowRight'].indexOf(event.key) > -1) {
                // left and right
                const isLeft = event.key === 'ArrowLeft';
                onValueChange(isLeft ? 'Happy' : 'Sad');
                event.stopPropagation();
            }
        }
    };

    useEffect(() => {
        setReady(true);
    }, []);

    // keep focus on the chosen face, so screen readers announce each change of mood
    useEffect(() => {
        (value === 'Happy' ? refHappy : refSad).current?.focus();
    }, [value]);

    useEffect(() => {
        window.addEventListener('keydown', checkAndToggleMoodIfLeftRight);

        return () => {
            window.removeEventListener('keydown', checkAndToggleMoodIfLeftRight);
        };
    }, [checkAndToggleMoodIfLeftRight, ready]);

    const onClick = (happy: boolean) => {
        onValueChange(happy ? 'Happy' : 'Sad');
        stopEditing();
    };

    const mood = {
        borderRadius: 15,
        border: '1px solid grey',
        backgroundColor: '#e6e6e6',
        padding: 15,
        textAlign: 'center' as const,
        display: 'inline-block',
    };

    const unselected = {
        paddingLeft: 10,
        paddingRight: 10,
        border: '1px solid transparent',
        padding: 4,
    };

    const selected = {
        paddingLeft: 10,
        paddingRight: 10,
        border: '1px solid lightgreen',
        padding: 4,
    };

    const happyStyle = isHappy(value) ? selected : unselected;
    const sadStyle = !isHappy(value) ? selected : unselected;

    return (
        // a radio group, so screen readers announce the faces as a choice of mood
        <div style={mood} role="radiogroup" aria-label="Mood">
            {/* only the chosen face is in the tab order, the arrow keys move between the faces */}
            <img
                ref={refHappy}
                src="https://www.ag-grid.com/example-assets/smileys/happy.png"
                alt="Happy"
                role="radio"
                aria-checked={isHappy(value)}
                tabIndex={isHappy(value) ? 0 : -1}
                onClick={() => onClick(true)}
                style={happyStyle}
            />
            <img
                ref={refSad}
                src="https://www.ag-grid.com/example-assets/smileys/sad.png"
                alt="Sad"
                role="radio"
                aria-checked={!isHappy(value)}
                tabIndex={isHappy(value) ? -1 : 0}
                onClick={() => onClick(false)}
                style={sadStyle}
            />
        </div>
    );
});
