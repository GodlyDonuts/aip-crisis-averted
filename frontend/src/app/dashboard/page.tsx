"use client";

import DatabricksDashboard from "@/components/DatabricksDashboard";
import ThreatComposition from "@/components/Dashboard/ThreatComposition";
import { VoiceAgent } from "@/components/VoiceAgent";
import { GlobeProvider } from "@/context/GlobeContext";
import { VoiceAgentProvider } from "@/context/VoiceChatContext";
import { CommandBar } from "@/components/console/CommandBar";

export default function DashboardPage() {
    return (
        <GlobeProvider>
            <VoiceAgentProvider>
                <div className="min-h-screen flex flex-col pt-shell">
                    <CommandBar active="analytics" />

                    <main className="flex-1 w-full">
                        <div className="max-w-[1600px] mx-auto px-6 lg:px-10 py-8 space-y-6">
                            {/* Title row */}
                            <div className="flex flex-wrap items-end justify-between gap-4">
                                <div>
                                    <div className="pt-num text-[9.5px] tracking-[0.28em] uppercase text-[var(--pt-text-faint)]">
                                        Analytics Module · Global Monitor
                                    </div>
                                    <h1 className="text-[22px] font-semibold tracking-tight text-[var(--pt-text)] mt-1">
                                        Analytical Engine
                                    </h1>
                                    <p className="text-[12px] text-[var(--pt-text-dim)] mt-1 max-w-2xl">
                                        Cross-crisis telemetry — severity correlation, funding
                                        coverage distribution, and operational deficit ranking
                                        across the global portfolio.
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className="pt-tag pt-tag-blue">
                                        <span className="pt-live-dot bg-[var(--pt-blue-bright)]" />
                                        S_Link Active
                                    </span>
                                </div>
                            </div>

                            <DatabricksDashboard />

                            {/* Multi-domain fusion view — ties Analytics to the synthesizer */}
                            <ThreatComposition />
                        </div>
                    </main>
                    <VoiceAgent />
                </div>
            </VoiceAgentProvider>
        </GlobeProvider>
    );
}
