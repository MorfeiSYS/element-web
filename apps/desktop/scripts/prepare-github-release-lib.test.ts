/*
Copyright 2026 MorfeiSYS

SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import {
    rewriteReleasesPackageFile,
    windowsFullNupkgName,
    windowsReleasesAssetName,
} from "./prepare-github-release-lib.ts";

describe("prepare-github-release-lib", () => {
    it("builds staged Windows asset names", () => {
        expect(windowsFullNupkgName("1.12.36", "x64")).toBe("element-desktop-1.12.36-win32-x64-full.nupkg");
        expect(windowsReleasesAssetName("arm64")).toBe("RELEASES-win32-arm64");
    });

    it("rewrites RELEASES package file name", () => {
        const src = "abcdef0123456789 element-desktop-1.12.36-full.nupkg 12345\n";
        const out = rewriteReleasesPackageFile(src, windowsFullNupkgName("1.12.36", "x64"));
        expect(out).toBe("abcdef0123456789 element-desktop-1.12.36-win32-x64-full.nupkg 12345\n");
    });
});