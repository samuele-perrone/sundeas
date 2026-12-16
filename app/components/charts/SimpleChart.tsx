"use client";

import { useEffect, useRef } from "react";
import { AreaSeries, ColorType, createChart, LineStyle, type IChartApi, type Time } from "lightweight-charts";

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/**
 * The beginner chart: one line for the daily closing price, with the highest point marked.
 * (The full trader's chart lives in ChartView, under "Advanced".)
 */
export default function SimpleChart({ points, highLabel }: { points: { time: string; close: number }[]; highLabel: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || points.length === 0) return;
    let chart: IChartApi | null = null;

    const draw = () => {
      chart?.remove();
      const text = cssVar("--muted") || "#5b6b82";
      const grid = cssVar("--border") || "#e1e7f0";
      const accent = cssVar("--accent") || "#1e3a8a";
      chart = createChart(el, {
        autoSize: true,
        layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: text, fontFamily: "inherit" },
        grid: { vertLines: { visible: false }, horzLines: { color: grid } },
        rightPriceScale: { borderVisible: false },
        timeScale: { borderVisible: false },
        handleScroll: false,
        handleScale: false,
      });
      const first = points[0].close;
      const last = points[points.length - 1].close;
      const up = last >= first;
      const series = chart.addSeries(AreaSeries, {
        lineColor: up ? "#16a34a" : "#dc2626",
        topColor: up ? "#16a34a33" : "#dc262633",
        bottomColor: "transparent",
        lineWidth: 2,
        priceLineVisible: false,
      });
      series.setData(points.map((p) => ({ time: p.time as Time, value: p.close })));
      const high = Math.max(...points.map((p) => p.close));
      series.createPriceLine({ price: high, color: accent, lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: true, title: highLabel });
      chart.timeScale().fitContent();
    };

    draw();
    const obs = new MutationObserver(draw); // redraw in the new colours when the theme switches
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      obs.disconnect();
      chart?.remove();
    };
  }, [points, highLabel]);

  return <div ref={ref} className="h-[260px] w-full sm:h-[320px]" role="img" aria-label="Price over time, with the highest point marked" />;
}
