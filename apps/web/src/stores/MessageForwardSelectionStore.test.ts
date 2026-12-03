/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { type MatrixClient } from "matrix-js-sdk/src/matrix";
import { mkMessage, getMockClientWithEventEmitter } from "test-utils";

import { MessageForwardSelectionStore } from "./MessageForwardSelectionStore";

describe("MessageForwardSelectionStore", () => {
    const roomId = "!r:example.org";
    let store: MessageForwardSelectionStore;
    let cli: MatrixClient;

    beforeEach(() => {
        store = MessageForwardSelectionStore.sharedInstance();
        store.clear();
        cli = getMockClientWithEventEmitter({ getSafeUserId: () => "@u:ex" }) as MatrixClient;
    });

    it("enters selection mode with the initial event", () => {
        const event = mkMessage({ room: roomId, user: "@u:ex", msg: "one", event: true });
        store.enter(roomId, cli, event);
        expect(store.getSnapshot().active).toBe(true);
        expect(store.getSelectedEvents()).toHaveLength(1);
    });

    it("returns selected events in chronological order", () => {
        const older = mkMessage({ room: roomId, user: "@u:ex", msg: "older", event: true, ts: 100 });
        const newer = mkMessage({ room: roomId, user: "@u:ex", msg: "newer", event: true, ts: 200 });
        store.enter(roomId, cli, newer);
        store.toggle(older, cli);
        const selected = store.getSelectedEvents();
        expect(selected.map((e) => e.getTs())).toEqual([100, 200]);
    });

    it("clears on room change", () => {
        const event = mkMessage({ room: roomId, user: "@u:ex", msg: "one", event: true });
        store.enter(roomId, cli, event);
        store.clear();
        expect(store.getSnapshot().active).toBe(false);
        expect(store.getSelectedEvents()).toHaveLength(0);
    });
});