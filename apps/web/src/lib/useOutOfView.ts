import { useEffect, useState } from "react";

/** The last of the elements that is not on screen, and which way it lies. `ids` are element ids. */
export function useOutOfView(ids: readonly string[]): { id: string; up: boolean } | null {
  const [hidden, setHidden] = useState<Record<string, "up" | "down">>({});
  const key = ids.join();
  useEffect(() => {
    // The header covers the top and the composer the bottom of the page.
    const seen = new IntersectionObserver(
      (entries) =>
        setHidden((was) => {
          const now = { ...was };
          for (const e of entries) {
            if (e.isIntersecting) delete now[e.target.id];
            else now[e.target.id] = e.boundingClientRect.top < (e.rootBounds?.top ?? 0) ? "up" : "down";
          }
          return now;
        }),
      { rootMargin: "-120px 0px -160px 0px" },
    );
    for (const id of key.split(",")) {
      const el = id && document.getElementById(id);
      if (el) seen.observe(el);
    }
    return () => seen.disconnect();
  }, [key]);
  const id = ids.filter((x) => hidden[x]).at(-1);
  return id ? { id, up: hidden[id] === "up" } : null;
}
