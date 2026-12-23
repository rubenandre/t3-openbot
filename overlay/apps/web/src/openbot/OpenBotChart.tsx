import { useEffect, useRef } from "react";

import { useRenderedAppearance } from "../hooks/useTheme";
import { useOpenBotModule } from "./openBotEmbedModule";

/** One of the charts bots write as text, drawn by OpenBot's own chart code. */
export function OpenBotChart({
  source,
  title,
  height,
  legend = true,
  narrow = false,
}: {
  readonly source: string;
  readonly title: string;
  readonly height: number;
  readonly legend?: boolean;
  readonly narrow?: boolean;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const module = useOpenBotModule();
  const colorScheme = useRenderedAppearance();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mounts a Solid chart into a dedicated empty DOM node
  useEffect(() => {
    if (!module || !mountRef.current) return;
    const chart = module.mountOpenBotChart(mountRef.current, {
      source,
      title,
      height,
      legend,
      narrow,
      colorScheme,
    });
    return () => chart?.dispose();
  }, [module, source, title, height, legend, narrow, colorScheme]);
  return <div ref={mountRef} className="min-w-0" style={{ minHeight: height }} />;
}
