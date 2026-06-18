import React from "react";
import { formatScore } from "./format";

/**
 * Severity badge with a fixed color scale:
 *   >= 4 critical (red), >= 3 high (orange), else elevated (gold).
 */
export function SeverityBadge({ severity }: { severity: number | null }) {
    if (severity === null || severity === undefined) {
        return <span className="pt-tag">SEV —</span>;
    }

    const tone =
        severity >= 4 ? "pt-tag-red" : severity >= 3 ? "pt-tag-orange" : "pt-tag-gold";
    const label = severity >= 4 ? "CRITICAL" : severity >= 3 ? "HIGH" : "ELEVATED";

    return (
        <span className={`pt-tag ${tone}`}>
            <span className="w-1 h-1 rounded-full bg-current" />
            SEV {formatScore(severity, 1)} · {label}
        </span>
    );
}
