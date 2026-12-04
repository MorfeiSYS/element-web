/*
Copyright 2026 Element Creations Ltd.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
*/

import { test, expect } from "../../element-web-test";

test.describe("Multi-message forward selection", () => {
    test.use({
        displayName: "Alice",
    });

    test("forwards two selected messages to another room", async ({ page, app }) => {
        const sourceRoomId = await app.client.createRoom({ name: "Source Room" });
        await app.client.createRoom({ name: "Destination" });
        await app.viewRoomByName("Source Room");

        await app.client.sendMessage(sourceRoomId, "First");
        await app.client.sendMessage(sourceRoomId, "Second");

        const timeline = page.locator(".mx_RoomView_messagePanel, .mx_Timeline");
        await expect(timeline.getByText("First", { exact: true })).toBeVisible();
        await expect(timeline.getByText("Second", { exact: true })).toBeVisible();

        await timeline.getByText("First", { exact: true }).click({ button: "right" });
        await page.getByRole("menuitem", { name: "Select messages" }).click();
        await expect(page.getByRole("toolbar", { name: "Message selection" })).toBeVisible();

        await timeline.getByText("Second", { exact: true }).click();
        await page.getByRole("button", { name: "Forward" }).click();

        const dialog = page.getByRole("dialog", { name: "Forward 2 messages" });
        await expect(dialog).toBeVisible();
        await dialog.getByPlaceholder("Search for rooms or people").fill("Destination");
        await dialog.getByRole("button", { name: "Send" }).first().click();

        await app.viewRoomByName("Destination");
        const destTimeline = page.locator(".mx_RoomView_messagePanel, .mx_Timeline");
        await expect(destTimeline.getByText("First", { exact: true })).toBeVisible({ timeout: 30_000 });
        await expect(destTimeline.getByText("Second", { exact: true })).toBeVisible();
    });
});
