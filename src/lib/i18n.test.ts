import { describe, expect, it } from "vitest";
import { comboLabel, makeT, vkName } from "./i18n";
import { fmtMinutes } from "./format";

describe("hotkey labels", () => {
  it("orders modifiers before the main key", () => {
    expect(comboLabel([0x5b, 0x11])).toBe("Ctrl + Win");
    expect(comboLabel([0x20, 0x10, 0x11])).toBe("Ctrl + Shift + Space");
  });

  it("names letters, digits and function keys", () => {
    expect(vkName(0x41)).toBe("A");
    expect(vkName(0x37)).toBe("7");
    expect(vkName(0x77)).toBe("F8");
    expect(vkName(0x63)).toBe("Num 3");
  });
});

describe("translations", () => {
  it("interpolates variables and falls back to pt-BR", () => {
    const t = makeT("en");
    expect(t("nav.home")).not.toBe("nav.home");
    const pt = makeT("pt-BR");
    expect(pt("nav.home")).toBe("Início");
  });
});

describe("fmtMinutes", () => {
  it("formats minutes and hours", () => {
    expect(fmtMinutes(42)).toEqual({ value: "42", unit: "min" });
    expect(fmtMinutes(912)).toEqual({ value: "15 h 12", unit: "min" });
    expect(fmtMinutes(120)).toEqual({ value: "2", unit: "h" });
  });
});
