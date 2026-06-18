import React from 'react';

interface MetricCardProps {
    label: string;
    value: string | number;
    highlight?: boolean;
}

export const MetricCard: React.FC<MetricCardProps> = ({ label, value, highlight }) => {
    return (
        <div className="px-5 py-4 min-w-0">
            <div className="pt-label">{label}</div>
            <div
                className={`pt-num text-[26px] leading-tight font-semibold tabular-nums mt-1.5 ${highlight ? 'text-[var(--pt-blue-bright)]' : 'text-[var(--pt-text)]'}`}
            >
                {value}
            </div>
        </div>
    );
};
