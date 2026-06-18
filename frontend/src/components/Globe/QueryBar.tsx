"use client";

/**
 * QueryBar
 *
 * Bottom-center text input for typing natural language queries on the globe page.
 * Sends queries through the Genie API and populates GenieChartData in context.
 */

import { useState, useCallback } from "react";
import { useGlobeContext } from "@/context/GlobeContext";
import { queryGenie } from "@/lib/api";

export default function QueryBar() {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { setGenieChartData, setAskResult } = useGlobeContext();

  const handleSubmit = useCallback(async () => {
    const q = input.trim();
    if (!q || loading) return;
    setLoading(true);
    setError(null);
    try {
      const result = await queryGenie(q);
      setAskResult(null);
      setGenieChartData({
        question: q,
        columns: result.columns ?? [],
        rows: result.rows ?? [],
        description: result.description,
        sql: result.sql,
      });
      setInput("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [input, loading, setGenieChartData, setAskResult]);

  return (
    <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-20 w-full max-w-lg px-4">
      <div
        className="pt-panel flex items-center gap-2 px-3 py-2 backdrop-blur-md shadow-xl"
        style={{ background: "color-mix(in srgb, var(--pt-surface) 92%, transparent)" }}
      >
        <input
          type="text"
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            if (error) setError(null);
          }}
          onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
          placeholder="Ask about the data..."
          className="pt-num flex-1 bg-transparent text-[12px] text-[var(--pt-text)] placeholder-[var(--pt-text-faint)] outline-none px-1"
        />
        <button
          type="button"
          onClick={handleSubmit}
          disabled={loading || !input.trim()}
          className="pt-btn pt-btn-primary shrink-0"
        >
          {loading ? "Querying…" : "Ask"}
        </button>
      </div>
      {error && (
        <p className="pt-num mt-2 text-[11px] text-[var(--pt-red-bright)] text-center">{error}</p>
      )}
    </div>
  );
}
