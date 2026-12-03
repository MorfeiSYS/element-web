/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React, { type JSX } from "react";
import { ForwardIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { _t } from "../../../languageHandler";
import dis from "../../../dispatcher/dispatcher";
import { Action } from "../../../dispatcher/actions";
import { type OpenForwardDialogPayload } from "../../../dispatcher/payloads/OpenForwardDialogPayload";
import { useTypedEventEmitterState } from "../../../hooks/useEventEmitter";
import {
    MessageForwardSelectionStore,
    MessageForwardSelectionStoreEvent,
} from "../../../stores/MessageForwardSelectionStore";
import AccessibleButton from "../elements/AccessibleButton";
import { type RoomPermalinkCreator } from "../../../utils/permalinks/Permalinks";

interface MessageForwardSelectionBarProps {
    roomId: string;
    permalinkCreator: RoomPermalinkCreator;
}

/**
 * Toolbar shown while the user is selecting messages to forward.
 */
export function MessageForwardSelectionBar({
    roomId,
    permalinkCreator,
}: Readonly<MessageForwardSelectionBarProps>): JSX.Element | null {
    const store = MessageForwardSelectionStore.sharedInstance();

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

    if (!active || selectionRoomId !== roomId) {
        return null;
    }

    const onCancel = (): void => {
        store.clear();
    };

    const onForward = (): void => {
        const events = store.getSelectedEvents();
        if (events.length === 0) return;
        dis.dispatch<OpenForwardDialogPayload>({
            action: Action.OpenForwardDialog,
            events,
            permalinkCreator,
        });
        store.clear();
    };

    return (
        <div className="mx_MessageForwardSelectionBar" role="toolbar" aria-label={_t("forward_selection|toolbar_label")}>
            <span className="mx_MessageForwardSelectionBar_count">
                {_t("forward_selection|selected_count", { count: selectedCount })}
            </span>
            <div className="mx_MessageForwardSelectionBar_actions">
                <AccessibleButton kind="primary" onClick={onForward} disabled={selectedCount === 0}>
                    <ForwardIcon width={20} height={20} />
                    {_t("action|forward")}
                </AccessibleButton>
                <AccessibleButton kind="link" onClick={onCancel}>
                    {_t("forward_selection|cancel")}
                </AccessibleButton>
            </div>
        </div>
    );
}