import React from 'react';

interface ChartShellProps {
    label: string;
    children: React.ReactNode;
    span?: 'full' | 'half';
}

export const ChartShell: React.FC<ChartShellProps> = ({ label, children, span = 'full' }) => {
    return (
        <div className={`pt-panel ${span === 'full' ? 'col-span-12' : 'col-span-12 lg:col-span-6'}`}>
            <div className="pt-panel-header">
                <span>{label}</span>
                <span className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 bg-[var(--pt-blue-bright)]" />
                    <span className="w-1.5 h-1.5 bg-[var(--pt-border-strong)]" />
                </span>
            </div>
            <div className="h-[300px] w-full p-4">
                {children}
            </div>
        </div>
    );
};
