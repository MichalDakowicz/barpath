import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

/** How far from the end still counts as reading the newest message. */
const NEAR = 80;

const distance = () => document.documentElement.scrollHeight - window.innerHeight - window.scrollY;

/**
 * Keeps the page at its end while the lifter is there. When they have scrolled up, nothing moves and
 * `unseen` tells that something came in below. `news` changes with every new row or word.
 */
export function useFollow(box: RefObject<HTMLElement | null>, news: string) {
  const near = useRef(true);
  const [unseen, setUnseen] = useState(false);

  const toEnd = useCallback(() => {
    near.current = true;
    setUnseen(false);
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
  }, []);

  useEffect(() => {
    const on = () => {
      near.current = distance() < NEAR;
      if (near.current) setUnseen(false);
    };
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  useLayoutEffect(() => {
    if (near.current) toEnd();
    else setUnseen(true);
  }, [news, toEnd]);

  // Fonts, the growing field and the window size move the end too. A card the lifter opens themselves must
  // not: they look at what they tapped.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let tapped = 0;
    const onTap = () => (tapped = performance.now());
    const size = new ResizeObserver(() => {
      if (performance.now() - tapped < 400) near.current = distance() < NEAR;
      else if (near.current) toEnd();
    });
    const thread = el.querySelector(".chat");
    thread?.addEventListener("click", onTap);
    size.observe(el);
    return () => {
      size.disconnect();
      thread?.removeEventListener("click", onTap);
    };
  }, [box, toEnd]);

  return { unseen, toEnd };
}
