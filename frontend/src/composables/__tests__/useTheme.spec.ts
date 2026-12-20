import { beforeEach, describe, expect, it } from "vitest";
import { setAdminThemeLock, useTheme } from "../useTheme";

describe("useTheme", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    setAdminThemeLock(false);
    useTheme().setTheme("light");
  });

  it("forces light mode on document while theme feature flag is disabled", () => {
    const { setTheme } = useTheme();
    setTheme("dark");
    expect(document.documentElement.getAttribute("data-theme")).toBeNull();
  });
});
