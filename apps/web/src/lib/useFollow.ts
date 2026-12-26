import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

/** How far from the end still counts as reading the newest message. */
const NEAR = 80;

const distance = () => document.documentElement.scrollHeight - window.innerHeight - window.scrollY;

/**
 * Keeps the page at its end while the lifter is there. When they have scrolled up, nothing moves and
 * `unseen` tells that something came in below. `news` changes with every new row or word, and is empty
 * while there is no thread: then the page is read from its top.
 */
export function useFollow(box: RefObject<HTMLElement | null>, news: string) {
  const near = useRef(true);
  const follows = useRef(false);
  follows.current = news !== "";
  const [unseen, setUnseen] = useState(false);

  const toEnd = useCallback(() => {
    near.current = true;
    setUnseen(false);
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
  }, []);

  useEffect(() => {
    let was = window.scrollY;
    const on = () => {
      const up = window.scrollY < was;
      was = window.scrollY;
      const atEnd = distance() < NEAR;
      if (atEnd) setUnseen(false);
      // Only going up leaves the end: rows that grow do not.
      if (atEnd || up) near.current = atEnd;
    };
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  useLayoutEffect(() => {
    if (!news) return;
    if (near.current) toEnd();
    else setUnseen(true);
  }, [news, toEnd]);

  // Fonts, the growing field and the window size move the end too. A card the lifter opens themselves must
  // not: they look at what they tapped.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let tapped = -Infinity;
    const onTap = () => (tapped = performance.now());
    const size = new ResizeObserver(() => {
      if (performance.now() - tapped < 400) near.current = distance() < NEAR;
      else if (near.current && follows.current) toEnd();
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
