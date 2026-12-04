/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import { type MatrixClient, type MatrixEvent, TypedEventEmitter } from "matrix-js-sdk/src/matrix";

import { getForwardableEvent } from "../events/forward/getForwardableEvent";

export const MessageForwardSelectionStoreEvent = {
    Update: "update",
} as const;

type MessageForwardSelectionStoreEvents =
    (typeof MessageForwardSelectionStoreEvent)[keyof typeof MessageForwardSelectionStoreEvent];

type EventHandlerMap = {
    [MessageForwardSelectionStoreEvent.Update]: () => void;
};

export interface MessageForwardSelectionSnapshot {
    active: boolean;
    roomId: string | null;
    selectedCount: number;
}

/**
 * Holds multi-message forward selection for the active room timeline.
 */
export class MessageForwardSelectionStore extends TypedEventEmitter<
    MessageForwardSelectionStoreEvents,
    EventHandlerMap
> {
    private roomId: string | null = null;
    private active = false;
    /** Forwardable events keyed by event id. */
    private selectedEvents = new Map<string, MatrixEvent>();

    public static sharedInstance(): MessageForwardSelectionStore {
        if (!window.mxMessageForwardSelectionStore) {
            window.mxMessageForwardSelectionStore = new MessageForwardSelectionStore();
        }
        return window.mxMessageForwardSelectionStore;
    }

    public getSnapshot(): MessageForwardSelectionSnapshot {
        return {
            active: this.active,
            roomId: this.roomId,
            selectedCount: this.selectedEvents.size,
        };
    }

    public isActiveForRoom(roomId: string | undefined): boolean {
        return this.active && !!roomId && this.roomId === roomId;
    }

    public isSelected(eventId: string | undefined): boolean {
        return !!eventId && this.selectedEvents.has(eventId);
    }

    public canSelect(mxEvent: MatrixEvent, cli: MatrixClient): boolean {
        return getForwardableEvent(mxEvent, cli) !== null;
    }

    /**
     * Enter selection mode for a room, optionally selecting an initial message.
     */
    public enter(roomId: string, cli: MatrixClient, initialEvent?: MatrixEvent): void {
        this.roomId = roomId;
        this.active = true;
        this.selectedEvents.clear();
        if (initialEvent) {
            this.addForwardable(initialEvent, cli);
        }
        this.emit(MessageForwardSelectionStoreEvent.Update);
    }

    public toggle(mxEvent: MatrixEvent, cli: MatrixClient): void {
        if (!this.active || mxEvent.getRoomId() !== this.roomId) return;
        const forwardable = getForwardableEvent(mxEvent, cli);
        if (!forwardable) return;
        const eventId = forwardable.getId();
        if (!eventId) return;
        if (this.selectedEvents.has(eventId)) {
            this.selectedEvents.delete(eventId);
        } else {
            this.selectedEvents.set(eventId, forwardable);
        }
        this.emit(MessageForwardSelectionStoreEvent.Update);
    }

    public getSelectedEvents(): MatrixEvent[] {
        return [...this.selectedEvents.values()].sort((a, b) => a.getTs() - b.getTs());
    }

    public clear(): void {
        this.active = false;
        this.roomId = null;
        this.selectedEvents.clear();
        this.emit(MessageForwardSelectionStoreEvent.Update);
    }

    private addForwardable(mxEvent: MatrixEvent, cli: MatrixClient): void {
        const forwardable = getForwardableEvent(mxEvent, cli);
        if (!forwardable) return;
        const eventId = forwardable.getId();
        if (!eventId) return;
        this.selectedEvents.set(eventId, forwardable);
    }
}

declare global {
    interface Window {
        mxMessageForwardSelectionStore?: MessageForwardSelectionStore;
    }
}
