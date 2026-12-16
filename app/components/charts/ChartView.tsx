"use client";

import { useEffect, useRef } from "react";
import {
  CandlestickSeries,
  ColorType,
  createChart,
  HistogramSeries,
  LineSeries,
  LineStyle,
  type IChartApi,
  type Time,
} from "lightweight-charts";
import type { Candle, Series } from "@/lib/technical/indicators";

export interface ChartOverlay {
  sma20: Series;
  sma50: Series;
  macdLine: Series;
  macdSignal: Series;
  macdHist: Series;
  trendlines: { kind: "resistance" | "support"; from: { time: string; price: number }; to: { time: string; price: number } }[];
  levels: { price: number; kind: "support" | "resistance"; touches: number }[];
  alerts: { level: number; direction: "above" | "below" }[];
}

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Candles + averages + trendlines + levels, with volume and MACD panes underneath. */
export default function ChartView({ candles, overlay }: { candles: Candle[]; overlay: ChartOverlay }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let chart: IChartApi | null = null;

    const draw = () => {
      chart?.remove();
      const text = cssVar("--muted") || "#5b6b82";
      const grid = cssVar("--border") || "#e1e7f0";
      chart = createChart(el, {
        autoSize: true,
        layout: {
          background: { type: ColorType.Solid, color: "transparent" },
          textColor: text,
          fontFamily: "inherit",
          panes: { separatorColor: grid },
        },
        grid: { vertLines: { color: grid }, horzLines: { color: grid } },
        rightPriceScale: { borderColor: grid },
        timeScale: { borderColor: grid },
      });

      const t = (i: number) => candles[i].time as Time;
      const line = (values: Series) =>
        values.flatMap((v, i) => (v == null ? [] : [{ time: t(i), value: v }]));

      // Pane 0: price
      const price = chart.addSeries(CandlestickSeries, {
        upColor: "#16a34a",
        downColor: "#dc2626",
        wickUpColor: "#16a34a",
        wickDownColor: "#dc2626",
        borderVisible: false,
      });
      price.setData(candles.map((c) => ({ time: c.time as Time, open: c.open, high: c.high, low: c.low, close: c.close })));
      const thin = { lineWidth: 1 as const, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false };
      chart.addSeries(LineSeries, { ...thin, color: "#f59e0b", title: "20d avg" }).setData(line(overlay.sma20));
      chart.addSeries(LineSeries, { ...thin, color: "#8b5cf6", title: "50d avg" }).setData(line(overlay.sma50));
      for (const tl of overlay.trendlines) {
        chart
          .addSeries(LineSeries, { ...thin, lineWidth: 2, color: tl.kind === "resistance" ? "#ef4444" : "#22c55e" })
          .setData([
            { time: tl.from.time as Time, value: tl.from.price },
            { time: tl.to.time as Time, value: tl.to.price },
          ]);
      }
      for (const lv of overlay.levels) {
        price.createPriceLine({
          price: lv.price,
          color: lv.kind === "support" ? "#22c55e" : "#ef4444",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `${lv.kind} (${lv.touches}×)`,
        });
      }
      for (const a of overlay.alerts) {
        price.createPriceLine({ price: a.level, color: "#3b82f6", lineWidth: 1, lineStyle: LineStyle.Dotted, title: `alert ${a.direction}` });
      }

      // Pane 1: volume
      chart
        .addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceLineVisible: false, lastValueVisible: false }, 1)
        .setData(candles.map((c) => ({ time: c.time as Time, value: c.volume, color: c.close >= c.open ? "#16a34a66" : "#dc262666" })));

      // Pane 2: MACD
      chart
        .addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, 2)
        .setData(
          overlay.macdHist.flatMap((v, i) => (v == null ? [] : [{ time: t(i), value: v, color: v >= 0 ? "#16a34a88" : "#dc262688" }]))
        );
      chart.addSeries(LineSeries, { ...thin, color: "#3b82f6", title: "MACD" }, 2).setData(line(overlay.macdLine));
      chart.addSeries(LineSeries, { ...thin, color: "#f59e0b", title: "signal" }, 2).setData(line(overlay.macdSignal));

      const panes = chart.panes();
      panes[0]?.setStretchFactor(0.64);
      panes[1]?.setStretchFactor(0.14);
      panes[2]?.setStretchFactor(0.22);
      chart.timeScale().fitContent();
    };

    draw();
    // Redraw with the new colours when the theme switches.
    const obs = new MutationObserver(draw);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      obs.disconnect();
      chart?.remove();
    };
  }, [candles, overlay]);

  return (
    <div
      ref={ref}
      className="h-[460px] w-full sm:h-[560px]"
      role="img"
      aria-label="Daily price chart with trendlines, support and resistance, volume and MACD"
    />
  );
}
