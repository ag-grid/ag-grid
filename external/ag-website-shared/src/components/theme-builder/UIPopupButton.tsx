import { keyframes } from '@emotion/react';
import styled from '@emotion/styled';
import {
    type Placement,
    type UseFloatingOptions,
    autoPlacement,
    autoUpdate,
    offset,
    shift,
    size,
    useFloating,
} from '@floating-ui/react';
import classnames from 'classnames';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import type React from 'react';

import { Card } from './Card';
import { useClickAwayListener } from './useClickAwayListener';

export type UIPopupButtonProps = {
    dropdownContent: ReactNode | ((close: () => void) => ReactNode);
    children: ReactNode;
    startDecorator?: React.ReactNode;
    endDecorator?: React.ReactNode;
    className?: string;
    dropdownClassName?: string;
    variant?: 'primary' | 'secondary';
    allowedPlacements?: Placement[];
    offset?: number;
    initialOpen?: boolean;
    onClose?: () => void;
};

// Open popups, oldest first; Escape closes only the newest.
const openPopups: object[] = [];

const focusableSelector = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * A version of MUI's menu component that can contain interactive UI in the dropdown. It doesn't close until you click outside the dropdown or press Escape.
 */
export const UIPopupButton = (props: UIPopupButtonProps) => {
    const floatingOptions: Partial<UseFloatingOptions> = {
        whileElementsMounted: autoUpdate,
        middleware: [
            autoPlacement({ allowedPlacements: props.allowedPlacements || ['right'] }),
            offset(8),
            shift({ padding: 8 }),
            size({
                padding: 8,
                apply({ availableWidth, availableHeight, elements }) {
                    if (elements.floating) {
                        elements.floating.style.setProperty(
                            '--popup-available-width',
                            `${Math.floor(availableWidth)}px`
                        );
                        elements.floating.style.setProperty(
                            '--popup-available-height',
                            `${Math.floor(availableHeight)}px`
                        );
                    }
                },
            }),
        ],
    };
    const { refs, floatingStyles, elements } = useFloating(floatingOptions);
    const [show, setShow] = useState(props.initialOpen ?? false);
    const buttonId = useId();

    const prevShow = useRef(show);
    const onCloseRef = useRef(props.onClose);
    onCloseRef.current = props.onClose;
    useEffect(() => {
        if (prevShow.current && !show) {
            onCloseRef.current?.();
        }
        prevShow.current = show;
    }, [show]);

    useClickAwayListener(() => setShow(false), [elements.domReference, elements.floating]);

    // Content that focuses itself as it opens keeps that focus.
    useEffect(() => {
        const popup = elements.floating;
        if (!show || !popup || popup.contains(document.activeElement)) {
            return;
        }
        const first = [...popup.querySelectorAll<HTMLElement>(focusableSelector)].find(
            (element) => !element.matches(':disabled')
        );
        (first ?? popup).focus();
    }, [show, elements.floating]);

    useEffect(() => {
        if (!show) {
            return;
        }
        const popup = {};
        openPopups.push(popup);
        // A menu inside the popup that closes on Escape marks the event handled, so one press closes one layer.
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.defaultPrevented || openPopups[openPopups.length - 1] !== popup) {
                return;
            }
            event.preventDefault();
            setShow(false);
            const button = elements.domReference;
            if (button instanceof HTMLElement && elements.floating?.contains(document.activeElement)) {
                button.focus();
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => {
            openPopups.splice(openPopups.indexOf(popup), 1);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [show, elements.domReference, elements.floating]);

    return (
        <>
            <Button
                className={classnames(props.className, {
                    'is-dropdown-visible': show,
                    [`variant-${props.variant || 'primary'}`]: true,
                })}
                onClick={() => setShow(!show)}
                ref={refs.setReference}
                id={buttonId}
                aria-haspopup="dialog"
                aria-expanded={show}
                color="neutral"
            >
                {props.startDecorator}
                {props.children}
                {props.endDecorator}
            </Button>
            {show && (
                <DropdownArea
                    ref={refs.setFloating}
                    style={floatingStyles}
                    className={props.dropdownClassName}
                    role="dialog"
                    aria-labelledby={buttonId}
                    tabIndex={-1}
                >
                    <div className="dropdownWrapper">
                        {typeof props.dropdownContent === 'function'
                            ? props.dropdownContent(() => setShow(false))
                            : props.dropdownContent}
                    </div>
                </DropdownArea>
            )}
        </>
    );
};

const Button = styled('button')`
    height: 44px;
    border-radius: 8px;
    font-weight: 500;
    display: flex;
    padding: 0 16px;
    align-items: center;
    justify-content: center;
    gap: 8px;
    box-shadow: 0px 3.76px 3.76px 0px hsla(0, 0%, 0%, 0.06);
    width: 100%;
    box-sizing: border-box;

    &.variant-secondary {
        background-color: var(--color-button-tertiary-bg);
        color: var(--color-button-tertiary-fg);
        border: 1px solid var(--color-button-tertiary-border);

        &:hover {
            color: var(--color-fg-primary);
            background-color: var(--color-bg-secondary);
        }
    }
`;

// An animation name written into a template literal is global - Emotion scopes
// only the ones this helper generates - so two components that each call theirs
// `scaleIn` share whichever the page inserted last.
const slideIn = keyframes`
    from {
        opacity: 0;
        transform: translateY(5px);
    }
    to {
        opacity: 1;
        transform: translateY(0px);
    }
`;

const DropdownArea = styled(Card)`
    z-index: 10010; // above a sticky site header (e.g. Studio's z-index:10002) so the dropdown isn't hidden
    position: absolute;
    pointer-events: all;
    max-height: calc(100vh - 16px);
    padding: 16px;
    overflow: auto;

    .dropdownWrapper {
        animation-timing-function: cubic-bezier(0.16, 1, 0.3, 1);
        animation: ${slideIn} 0.1s;
    }
`;
