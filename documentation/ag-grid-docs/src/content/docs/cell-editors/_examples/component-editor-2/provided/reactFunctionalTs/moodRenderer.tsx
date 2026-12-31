import React, { useMemo } from 'react';

import type { CustomCellRendererProps } from 'ag-grid-react';

export default (props: CustomCellRendererProps) => {
    const imageForMood = (mood: string) =>
        'https://www.ag-grid.com/example-assets/smileys/' + (mood === 'Happy' ? 'happy.png' : 'sad.png');

    const mood = useMemo(() => imageForMood(props.value), [props.value]);

    return (
        <div className="mood-renderer">
            <img width="20px" src={mood} alt={props.value === 'Happy' ? 'Happy' : 'Sad'} />
        </div>
    );
};
