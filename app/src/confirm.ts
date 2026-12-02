/** Confirmation aux couleurs de l'outil, à la place de window.confirm. */
export function askConfirm(options: { title: string; message?: string; confirm: string }): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "confirm-dialog";
    const title = document.createElement("h2");
    title.textContent = options.title;
    dialog.append(title);
    if (options.message) {
      const message = document.createElement("p");
      message.textContent = options.message;
      dialog.append(message);
    }
    const button = (label: string, className: string, value: string) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = className;
      b.textContent = label;
      b.addEventListener("click", () => dialog.close(value));
      return b;
    };
    const cancel = button("Annuler", "ghost", "");
    const actions = document.createElement("div");
    actions.className = "row dialog-actions";
    actions.append(cancel, button(options.confirm, "confirm-danger", "ok"));
    dialog.append(actions);
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "ok");
    });
    document.body.append(dialog);
    dialog.showModal();
    cancel.focus(); // Entrée par réflexe ne détruit rien
  });
}
