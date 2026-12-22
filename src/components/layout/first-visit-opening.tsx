"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import styles from "./first-visit-opening.module.css";

/** Show on each full site entry/reload, but not on internal SPA route changes. */
export function FirstVisitOpening() {
  // Rendering the splash in the first paint avoids a flash of the page before hydration.
  const [visible, setVisible] = useState(true);
  const pathname = usePathname();
  // The landing page has its own hero animation, so the splash stays out of its way.
  const isLanding = pathname === "/";

  useEffect(() => {
    let ready = document.readyState === "complete";
    let minimumElapsed = false;
    let closed = false;
    const dismiss = () => {
      if (!closed && ready && minimumElapsed) {
        closed = true;
        setVisible(false);
      }
    };
    const onLoad = () => { ready = true; dismiss(); };
    if (!ready) window.addEventListener("load", onLoad, { once: true });
    // One full blink loop is visible even if the site loads immediately.
    const minimum = window.setTimeout(() => { minimumElapsed = true; dismiss(); }, 3000);
    // Preserve the original escape hatch if a browser resource never completes.
    const maximum = window.setTimeout(() => { closed = true; setVisible(false); }, 15000);
    return () => {
      window.removeEventListener("load", onLoad);
      window.clearTimeout(minimum);
      window.clearTimeout(maximum);
    };
  }, []);

  if (isLanding || !visible) return null;
  return (
    <div className={styles.overlay} role="status" aria-label="Zahn Uni wird geöffnet" aria-live="polite">
      <div className={styles.stage}>
        <Image
          className={styles.face}
          src="/branding/zahn-uni-opening-face.webp"
          alt=""
          width={540}
          height={405}
          priority
          unoptimized
        />
        <Image
          className={styles.logo}
          src="/branding/zahn-uni-rabbit-and-tooth.png"
          alt="Zahn Uni"
          width={910}
          height={560}
          priority
          unoptimized
        />
      </div>
    </div>
  );
}
