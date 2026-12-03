/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React, { type JSX, type MouseEvent, type ReactNode } from "react";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";

import { MatrixClientPeg } from "../../../MatrixClientPeg";
import { useTypedEventEmitterState } from "../../../hooks/useEventEmitter";
import {
    MessageForwardSelectionStore,
    MessageForwardSelectionStoreEvent,
} from "../../../stores/MessageForwardSelectionStore";
import StyledCheckbox from "../elements/StyledCheckbox";

interface EventTileForwardSelectionWrapProps {
    mxEvent: MatrixEvent;
    children: ReactNode;
}

/**
 * Adds forward-selection checkboxes and click-to-toggle when selection mode is active.
 */
export function EventTileForwardSelectionWrap({
    mxEvent,
    children,
}: Readonly<EventTileForwardSelectionWrapProps>): JSX.Element {
    const store = MessageForwardSelectionStore.sharedInstance();
    const cli = MatrixClientPeg.safeGet();
    const roomId = mxEvent.getRoomId();

    const { active, selectionRoomId, selectedCount } = useTypedEventEmitterState(
        store,
        MessageForwardSelectionStoreEvent.Update,
        () => {
            const snapshot = store.getSnapshot();
            return {
                active: snapshot.active,
                selectionRoomId: snapshot.roomId,
                selectedCount: snapshot.selectedCount,
            };
        },
    );

    const eventId = mxEvent.getId();
    const showSelection = active && selectionRoomId === roomId;
    const canSelect = showSelection && store.canSelect(mxEvent, cli);
    const isSelected = showSelection && store.isSelected(eventId);

    if (!showSelection) {
        return <>{children}</>;
    }

    const onToggle = (): void => {
        if (!canSelect) return;
        store.toggle(mxEvent, cli);
    };

    const onRowClick = (ev: MouseEvent): void => {
        const target = ev.target as HTMLElement;
        if (target.closest("a, button, input, textarea, select, [role='button']")) return;
        onToggle();
    };

    return (
        <div
            className="mx_EventTileForwardSelectionWrap"
            data-selection-active={selectedCount > 0 || undefined}
            onClick={canSelect ? onRowClick : undefined}
        >
            {canSelect ? (
                <StyledCheckbox
                    className="mx_EventTileForwardSelectionWrap_checkbox"
                    checked={isSelected}
                    onChange={onToggle}
                    onClick={(e) => e.stopPropagation()}
                />
            ) : (
                <span className="mx_EventTileForwardSelectionWrap_checkboxSpacer" aria-hidden="true" />
            )}
            <div className="mx_EventTileForwardSelectionWrap_tile">{children}</div>
        </div>
    );
}