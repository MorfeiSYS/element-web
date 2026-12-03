/*
Copyright 2026 MorfeiSYS

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import {
    compareVersions,
    findMacReleasesJsonAsset,
    findWindowsNupkgAsset,
    isVersionNewer,
    normalizeVersion,
    windowsFullNupkgName,
} from "./github-release-update-lib.js";

describe("github-release-update-lib", () => {
    it("normalizes version tags", () => {
        expect(normalizeVersion("v1.12.36")).toBe("1.12.36");
        expect(normalizeVersion("1.12.36")).toBe("1.12.36");
    });

    it("compares versions", () => {
        expect(isVersionNewer("1.12.37", "1.12.36")).toBe(true);
        expect(isVersionNewer("1.12.36", "1.12.36")).toBe(false);
        expect(compareVersions("1.12.36", "1.12.35")).toBeGreaterThan(0);
    });

    it("finds Windows nupkg assets by architecture", () => {
        const assets = [
            {
                name: windowsFullNupkgName("1.12.36", "x64"),
                browser_download_url: "https://example.com/x64.nupkg",
            },
            {
                name: windowsFullNupkgName("1.12.36", "arm64"),
                browser_download_url: "https://example.com/arm64.nupkg",
            },
        ];
        expect(findWindowsNupkgAsset(assets, "1.12.36", "x64")?.browser_download_url).toContain("x64");
        expect(findWindowsNupkgAsset(assets, "1.12.36", "arm64")?.browser_download_url).toContain("arm64");
    });

    it("falls back to legacy x64 nupkg name", () => {
        const assets = [
            {
                name: "element-desktop-1.12.36-full.nupkg",
                browser_download_url: "https://example.com/legacy.nupkg",
            },
        ];
        expect(findWindowsNupkgAsset(assets, "1.12.36", "x64")?.name).toBe("element-desktop-1.12.36-full.nupkg");
        expect(findWindowsNupkgAsset(assets, "1.12.36", "arm64")).toBeUndefined();
    });

    it("finds macOS releases.json asset", () => {
        const assets = [{ name: "releases.json", browser_download_url: "https://example.com/releases.json" }];
        expect(findMacReleasesJsonAsset(assets)?.name).toBe("releases.json");
    });
});