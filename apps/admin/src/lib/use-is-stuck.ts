import { useEffect, useRef, useState } from "react";

/** Whether the element after the returned ref has scrolled up to the top and sticks there. */
export function useIsStuck() {
  const sentinel = useRef<HTMLDivElement>(null);
  const [isStuck, setIsStuck] = useState(false);
  useEffect(() => {
    const element = sentinel.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setIsStuck(!entry.isIntersecting));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [sentinel, isStuck] as const;
}
