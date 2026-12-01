/** Replaces the page with a readable message when the application could not start. */
export function showBootError(root: HTMLElement, error: unknown): void {
  const box = document.createElement("div");
  box.className = "boot-error";
  box.setAttribute("role", "alert");
  const title = document.createElement("p");
  title.textContent = "L'application n'a pas pu démarrer.";
  const detail = document.createElement("pre");
  detail.textContent = error instanceof Error ? error.message : String(error);
  const hint = document.createElement("p");
  hint.textContent = "Recharge la page ; si l'erreur persiste, consulte la console du navigateur.";
  box.append(title, detail, hint);
  root.replaceChildren(box);
}
