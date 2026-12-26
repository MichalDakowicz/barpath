import { useEffect, type RefObject } from "react";

/** Phone browsers lay the keyboard over the page: writes its height to `--keyboard` on the element, so the composer can sit on top of it. */
export function useKeyboardInset(box: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const on = () => {
      // Pinch zoom shrinks the visible part too, but no keyboard is open then.
      const hidden = view.scale > 1.01 ? 0 : Math.max(0, window.innerHeight - view.height - view.offsetTop);
      box.current?.style.setProperty("--keyboard", `${Math.round(hidden)}px`);
    };
    view.addEventListener("resize", on);
    view.addEventListener("scroll", on);
    return () => {
      view.removeEventListener("resize", on);
      view.removeEventListener("scroll", on);
    };
  }, [box]);
}
