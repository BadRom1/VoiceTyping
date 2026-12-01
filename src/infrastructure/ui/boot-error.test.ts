// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { showBootError } from "./boot-error";

describe("showBootError", () => {
  it("replaces the page with the error message", () => {
    const root = document.createElement("main");
    root.textContent = "old content";
    showBootError(root, new Error("AudioContext is not defined"));
    expect(root.textContent).not.toContain("old content");
    expect(root.querySelector('[role="alert"]')?.textContent).toContain("L'application n'a pas pu démarrer.");
    expect(root.querySelector("pre")?.textContent).toBe("AudioContext is not defined");
  });

  it("shows a value that is not an Error as text, never as markup", () => {
    const root = document.createElement("main");
    showBootError(root, "<b>boom</b>");
    expect(root.querySelector("pre")?.textContent).toBe("<b>boom</b>");
    expect(root.querySelector("b")).toBeNull();
  });
});
