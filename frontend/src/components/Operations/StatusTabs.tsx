"use client";

import React from "react";

export type StatusFilter = "all" | "pending" | "approved" | "rejected";

const TABS: { key: StatusFilter; label: string }[] = [
    { key: "all", label: "All" },
    { key: "pending", label: "Pending" },
    { key: "approved", label: "Approved" },
    { key: "rejected", label: "Rejected" },
];

interface StatusTabsProps {
    active: StatusFilter;
    counts: Record<StatusFilter, number>;
    onChange: (filter: StatusFilter) => void;
}

export function StatusTabs({ active, counts, onChange }: StatusTabsProps) {
    return (
        <div className="inline-flex items-center border border-[var(--pt-border)] bg-[var(--pt-bg-deep)] rounded-[2px] divide-x divide-[var(--pt-border)]">
            {TABS.map((tab) => {
                const isActive = active === tab.key;
                return (
                    <button
                        key={tab.key}
                        onClick={() => onChange(tab.key)}
                        className={`px-4 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] transition-colors ${isActive
                            ? "bg-[var(--pt-blue-ghost)] text-[var(--pt-blue-bright)] shadow-[inset_0_-2px_0_var(--pt-blue-bright)]"
                            : "text-[var(--pt-text-faint)] hover:text-[var(--pt-text-dim)] hover:bg-[var(--pt-surface)]"
                            }`}
                    >
                        {tab.label}
                        <span className={`ml-2 pt-num tabular-nums ${isActive ? "text-[var(--pt-blue-bright)]" : "text-[var(--pt-text-faint)]"}`}>
                            {counts[tab.key]}
                        </span>
                    </button>
                );
            })}
        </div>
    );
}
