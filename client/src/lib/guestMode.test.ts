// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { GUEST_PATH, isGuestMode, leaveGuestMode } from "./guestLibrary";

afterEach(() => {
  localStorage.clear();
  history.replaceState(null, "", "/");
});

describe("explicit guest entry", () => {
  it("opens the guest library without changing the mode flag for other tabs", () => {
    history.replaceState(null, "", GUEST_PATH + "?source=share");
    expect(isGuestMode()).toBe(true);
    expect(localStorage.getItem("fihrist:guest-mode:v1")).toBeNull();
    history.replaceState(null, "", "/library");
    expect(isGuestMode()).toBe(false);
  });

  it("keeps old guest installs on /library usable, without affecting sign-in", () => {
    localStorage.setItem("fihrist:guest-mode:v1", "1");
    history.replaceState(null, "", "/library");
    expect(isGuestMode()).toBe(true);
    history.replaceState(null, "", "/sign-in");
    expect(isGuestMode()).toBe(false);
    leaveGuestMode();
    history.replaceState(null, "", "/library");
    expect(isGuestMode()).toBe(false);
  });
});
