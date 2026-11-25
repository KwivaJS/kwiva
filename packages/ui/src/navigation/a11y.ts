// Route focus + screen-reader announcement (soft visits only).

const ANNOUNCER_ID = "kwiva-route-announcer";

/** Move focus to the new page's h1 (or the root), without scrolling twice. */
export function focusRoute(root: Element | null): void {
  if (typeof document === "undefined" || root === null) return;
  const target = root.querySelector("h1") ?? root;
  if (typeof HTMLElement === "undefined" || !(target instanceof HTMLElement))
    return;
  if (!target.hasAttribute("tabindex")) target.tabIndex = -1;
  target.focus({ preventScroll: true });
}

/** Announce the destination politely to assistive technology. */
export function announceRoute(url: string): void {
  if (typeof document === "undefined") return;
  let announcer = document.getElementById(ANNOUNCER_ID);
  if (announcer === null) {
    announcer = document.createElement("div");
    announcer.id = ANNOUNCER_ID;
    announcer.setAttribute("aria-live", "polite");
    announcer.setAttribute("role", "status");
    announcer.style.position = "absolute";
    announcer.style.width = "1px";
    announcer.style.height = "1px";
    announcer.style.overflow = "hidden";
    announcer.style.clipPath = "inset(50%)";
    document.body.append(announcer);
  }
  let path = url;
  try {
    path = new URL(url, window.location.origin).pathname;
  } catch {
    // Keep the raw target when the URL cannot be parsed.
  }
  announcer.textContent = `Navigated to ${path}`;
}

/** Focus + announce after a committed visit or history restore. */
export function focusAndAnnounce(url: string): void {
  focusRoute(document.getElementById("root"));
  announceRoute(url);
}
