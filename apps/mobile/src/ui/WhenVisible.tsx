import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useWindowDimensions, View, type ViewInstance } from "react-native";

/** Scroll ticks from the enclosing Screen. Subscribers get called; the screen itself never re-renders. */
export interface ScrollFeed {
  subscribe: (l: () => void) => () => void;
}

export const ScrollFeedContext = createContext<ScrollFeed | null>(null);

// Draw a little before the box scrolls in, so it is there by the time it is seen.
const MARGIN = 300;

/**
 * Keeps an empty box of the final height until it is near the viewport, then mounts the
 * children and keeps them. Outside a Screen there is nothing to wait for, so it mounts at once.
 */
export function WhenVisible({ height, children }: { height: number; children: ReactNode }) {
  const feed = useContext(ScrollFeedContext);
  const { height: screenH } = useWindowDimensions();
  const [shown, setShown] = useState(false);
  const box = useRef<ViewInstance>(null);

  const check = useCallback(() => {
    box.current?.measureInWindow((_x, y, _w, h) => {
      if (y < screenH + MARGIN && y + h > -MARGIN) setShown(true);
    });
  }, [screenH]);

  useEffect(() => {
    if (shown || !feed) return;
    return feed.subscribe(check);
  }, [shown, feed, check]);

  if (shown || !feed) return <>{children}</>;
  return <View ref={box} onLayout={check} style={{ height }} />;
}
