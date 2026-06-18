import React from 'react';

interface DataRowProps {
    label: string;
    value: string | number;
    subValue?: string;
    trend?: number;
}

export const DataRow: React.FC<DataRowProps> = ({ label, value, subValue, trend }) => {
    return (
        <div className="grid grid-cols-[2fr_1fr_1fr] gap-4 py-3 hover:bg-[rgba(151,166,181,0.04)] transition-colors items-center group">
            <div className="px-4">
                <div className="text-[13px] font-medium text-[var(--pt-text)]">
                    {label}
                </div>
                {subValue && (
                    <div className="pt-num text-[9.5px] uppercase tracking-[0.14em] text-[var(--pt-text-faint)] mt-0.5">
                        {subValue}
                    </div>
                )}
            </div>
            <div className="text-right pt-num tabular-nums text-[13px] text-[var(--pt-text-dim)] group-hover:text-[var(--pt-text)] transition-colors">
                {value}
            </div>
            <div className="text-right px-4">
                {trend !== undefined && (
                    <span className={`pt-tag ${trend >= 60 ? 'pt-tag-red' : trend >= 30 ? 'pt-tag-orange' : 'pt-tag-green'}`}>
                        {trend}%
                    </span>
                )}
            </div>
        </div>
    );
};
