import { useCallback, useEffect, useRef, useState } from "react";
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, ScrollViewInstance } from "react-native";

/** How far from the end still counts as reading the newest message. */
const NEAR = 60;
/** How long after a touch a change of height is the lifter's own doing: a card they opened or closed. */
const OWN_MS = 600;

/**
 * Keeps the thread at its end while the lifter is there. When they have scrolled up, nothing moves and
 * `unseen` tells that something came in below. `news` changes with every new row or word, and is empty
 * while there is no thread: then the screen is read from its top.
 * `away` is the last of the `watched` rows that is out of view; rows report where they lie through `place`.
 */
export function useThreadScroll(news: string, watched: readonly string[]) {
  const list = useRef<ScrollViewInstance>(null);
  const near = useRef(true);
  const touched = useRef(0);
  const view = useRef({ y: 0, height: 0, content: 0 });
  const places = useRef(new Map<string, { y: number; height: number }>());
  const [unseen, setUnseen] = useState(false);
  const [away, setAway] = useState<{ id: string; up: boolean } | null>(null);

  // New rows can be reported a moment before they are laid out natively: once more when they are.
  const again = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(again.current), []);
  const end = () => void (near.current && list.current?.scrollToEnd({ animated: false }));
  const follow = () => {
    if (news === "") return;
    end();
    clearTimeout(again.current);
    again.current = setTimeout(end, 80);
  };
  const ids = watched.join();
  const look = useCallback(() => {
    const { y, height } = view.current;
    if (!height) return;
    let found: { id: string; up: boolean } | null = null;
    for (const id of ids.split(",")) {
      const at = places.current.get(id);
      if (at && (at.y + at.height < y + 40 || at.y > y + height - 40)) found = { id, up: at.y < y };
    }
    setAway((was) => (was?.id === found?.id && was?.up === found?.up ? was : found));
  }, [ids]);
  useEffect(look, [look]);

  const toEnd = useCallback(() => {
    near.current = true;
    touched.current = 0;
    setUnseen(false);
    list.current?.scrollToEnd({ animated: false });
  }, []);

  const first = useRef(true);
  useEffect(() => {
    if (!first.current && !near.current) setUnseen(true);
    first.current = false;
  }, [news]);

  /** `moved` is how far the thread went down. Only going up leaves the end: rows that grow do not. */
  const measure = (moved: number) => {
    const { y, height, content } = view.current;
    const atEnd = y + height >= content - NEAR;
    if (atEnd) setUnseen(false);
    if (atEnd || moved < 0) near.current = atEnd;
  };

  return {
    list,
    unseen,
    away,
    toEnd,
    place: useCallback(
      (id: string, e: LayoutChangeEvent) => {
        const { y, height } = e.nativeEvent.layout;
        places.current.set(id, { y, height });
        look();
      },
      [look],
    ),
    show: (id: string) => {
      const at = places.current.get(id);
      if (at) list.current?.scrollTo({ y: Math.max(0, at.y - 12), animated: false });
    },
    scrollProps: {
      ref: list,
      scrollEventThrottle: 64,
      onTouchStart: () => (touched.current = performance.now()),
      onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
        const moved = contentOffset.y - view.current.y;
        view.current = { y: contentOffset.y, height: layoutMeasurement.height, content: contentSize.height };
        measure(moved);
        look();
      },
      // The keyboard, the growing field and the reply line shrink the list: stay at the end if the lifter was there.
      onLayout: (e: LayoutChangeEvent) => {
        view.current.height = e.nativeEvent.layout.height;
        follow();
        look();
      },
      onContentSizeChange: (_: number, height: number) => {
        view.current.content = height;
        if (performance.now() - touched.current < OWN_MS) measure(-1);
        else follow();
      },
    },
  };
}
