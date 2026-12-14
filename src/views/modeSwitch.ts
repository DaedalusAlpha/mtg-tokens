import type { AppState } from "../state.ts";

/** "By set | By name" switch at the top of the set picker and search-by-name screens. */
export function modeSwitchHtml(active: "set" | "name"): string {
  const btn = (mode: "set" | "name", label: string) =>
    `<button type="button" class="mode-btn ${active === mode ? "active" : ""}" data-mode="${mode}" aria-pressed="${active === mode}">${label}</button>`;
  return `<div class="mode-switch" id="mode-switch" role="group" aria-label="Log tokens">${btn("set", "By set")}${btn("name", "By name")}</div>`;
}

export function bindModeSwitch(root: HTMLElement, app: AppState): void {
  root.querySelector("#mode-switch")?.addEventListener("click", (event) => {
    const mode = (event.target as HTMLElement).closest<HTMLElement>("[data-mode]")?.dataset.mode;
    if (mode === "set" && app.view !== "picker") app.goToPicker();
    if (mode === "name" && app.view !== "search") app.goToSearch();
  });
}
