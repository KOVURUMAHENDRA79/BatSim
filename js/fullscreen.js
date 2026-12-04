export function setupFullscreen(panel, button, dialog, feedback) {
  const anchor = document.createComment("Live simulation panel");
  panel.before(anchor);
  const nativeActive = () => document.fullscreenElement === panel;

  function updateButton() {
    const expanded = dialog.open || nativeActive();
    const label = dialog.open ? "Exit expanded view" : expanded ? "Exit fullscreen" : "Enter fullscreen";
    button.classList.toggle("is-expanded", expanded);
    button.setAttribute("aria-label", label);
    button.title = label;
  }

  function expandInPage() {
    dialog.append(panel);
    dialog.showModal();
    feedback.textContent = "Expanded view is active.";
    updateButton();
    button.focus({ preventScroll: true });
  }

  dialog.addEventListener("close", () => {
    anchor.after(panel);
    feedback.textContent = "";
    updateButton();
    button.focus({ preventScroll: true });
  });

  document.addEventListener("fullscreenchange", updateButton);

  button.addEventListener("click", async () => {
    if (dialog.open) {
      dialog.close();
      return;
    }
    if (nativeActive()) {
      try {
        await document.exitFullscreen();
      } catch {
        feedback.textContent = "Press Escape to exit fullscreen.";
      }
      return;
    }

    if (document.fullscreenEnabled && panel.requestFullscreen) {
      button.disabled = true;
      try {
        await panel.requestFullscreen();
      } catch {
        expandInPage();
      } finally {
        button.disabled = false;
        button.focus({ preventScroll: true });
      }
    } else {
      expandInPage();
    }
  });

  return { get active() { return dialog.open || nativeActive(); }, get pending() { return button.disabled; } };
}
