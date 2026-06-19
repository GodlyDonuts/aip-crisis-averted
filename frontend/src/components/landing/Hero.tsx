'use client';

import React, { useRef, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { useTheme } from './ThemeProvider';

const THREAT_ROWS = [
    { country: 'Yemen', iso: 'YEM', score: '0.74', band: 'CRITICAL', color: '#e76a6e' },
    { country: 'Sudan', iso: 'SDN', score: '0.73', band: 'CRITICAL', color: '#e76a6e' },
    { country: 'Mali', iso: 'MLI', score: '0.67', band: 'SEVERE', color: '#ec9358' },
    { country: 'Haiti', iso: 'HTI', score: '0.66', band: 'SEVERE', color: '#ec9358' },
    { country: 'Myanmar', iso: 'MMR', score: '0.65', band: 'SEVERE', color: '#ec9358' },
];

/** Tiny live UTC readout for the panel header. */
function PanelClock() {
    const [t, setT] = useState<string | null>(null);
    useEffect(() => {
        const pad = (n: number) => String(n).padStart(2, '0');
        const tick = () => {
            const d = new Date();
            setT(`${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}Z`);
        };
        tick();
        const id = setInterval(tick, 1000);
        return () => clearInterval(id);
    }, []);
    return <span className="font-mono tabular-nums">{t ?? '—'}</span>;
}

export default function Hero() {
    const sectionRef = useRef<HTMLElement>(null);
    const { registerSection } = useTheme();

    useEffect(() => {
        registerSection('hero', 'phase1', sectionRef);
    }, [registerSection]);

    return (
        <section
            ref={sectionRef}
            className="relative min-h-screen flex flex-col items-center justify-center bg-grid overflow-hidden pt-28 pb-20"
        >
            {/* Ambient glow */}
            <div
                className="absolute top-[28%] left-1/2 -translate-x-1/2 -translate-y-1/2 w-[1000px] h-[620px] rounded-full blur-[200px] pointer-events-none transition-all duration-[600ms]"
                style={{ background: 'color-mix(in srgb, var(--phase-accent) 5%, transparent)' }}
            />

            <div className="relative z-10 max-w-[1000px] mx-auto px-6 text-center">
                {/* Eyebrow status line */}
                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.7, ease: [0.25, 0.1, 0.25, 1] }}
                    className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-[3px] mb-8 transition-colors duration-[600ms]"
                    style={{
                        border: '1px solid var(--phase-border)',
                        background: 'color-mix(in srgb, var(--phase-accent) 7%, transparent)',
                    }}
                >
                    <span
                        className="w-1.5 h-1.5 rounded-full pulse-soft"
                        style={{ background: 'var(--phase-accent)' }}
                    />
                    <span
                        className="font-mono text-[10px] tracking-[0.26em] uppercase"
                        style={{ color: 'var(--phase-text-secondary)' }}
                    >
                        Geospatial Intelligence Platform · Live
                    </span>
                </motion.div>

                <motion.h1
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.8, ease: [0.25, 0.1, 0.25, 1] }}
                    className="heading-massive"
                >
                    The signals don&apos;t connect themselves.
                </motion.h1>

                <motion.p
                    initial={{ opacity: 0, y: 15 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.8, delay: 0.15, ease: [0.25, 0.1, 0.25, 1] }}
                    className="mt-7 text-lg sm:text-xl max-w-[660px] mx-auto leading-relaxed phase-text-secondary"
                >
                    One operating picture fusing humanitarian crises, armed conflict,
                    and global trade — turned into governed, human-approved decisions.
                </motion.p>

                <motion.div
                    initial={{ opacity: 0, y: 15 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.8, delay: 0.3, ease: [0.25, 0.1, 0.25, 1] }}
                    className="mt-9 flex items-center justify-center gap-3 flex-wrap"
                >
                    <Link
                        href="/agent"
                        className="group inline-flex items-center gap-2.5 text-[11px] font-bold tracking-[0.18em] uppercase px-6 py-3 rounded-[3px] transition-all duration-300"
                        style={{
                            backgroundColor: 'var(--phase-cta-bg)',
                            color: 'var(--phase-cta-text)',
                        }}
                    >
                        Open the Agent
                        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" className="transition-transform duration-300 group-hover:translate-x-0.5">
                            <path d="M3 8h10M9 4l4 4-4 4" />
                        </svg>
                    </Link>
                    <Link
                        href="/globe"
                        className="inline-flex items-center gap-2 text-[11px] font-bold tracking-[0.18em] uppercase px-6 py-3 rounded-[3px] border transition-all duration-300 hover:border-[color-mix(in_srgb,var(--phase-accent)_60%,transparent)]"
                        style={{
                            borderColor: 'var(--phase-border)',
                            color: 'var(--phase-text)',
                        }}
                    >
                        Enter the Globe
                    </Link>
                </motion.div>
            </div>

            {/* Operating-picture panel */}
            <motion.div
                initial={{ opacity: 0, y: 40 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 1, delay: 0.4, ease: [0.25, 0.1, 0.25, 1] }}
                className="relative z-10 w-full max-w-[1080px] mx-auto px-6 mt-16 sm:mt-20"
            >
                <div
                    className="rounded-[6px] overflow-hidden transition-colors duration-[600ms] shadow-[0_24px_80px_-20px_rgba(0,0,0,0.7)]"
                    style={{
                        background: 'var(--phase-window-bg)',
                        border: '1px solid var(--phase-window-border)',
                    }}
                >
                    {/* Panel header bar — operational, not mac-window */}
                    <div
                        className="flex items-center justify-between px-4 h-[34px] border-b transition-colors duration-[600ms]"
                        style={{
                            borderColor: 'var(--phase-window-border)',
                            background: 'color-mix(in srgb, var(--phase-text) 3%, transparent)',
                        }}
                    >
                        <div className="flex items-center gap-2.5">
                            <span className="w-1.5 h-1.5 rounded-full pulse-soft" style={{ background: '#72ca9b' }} />
                            <span
                                className="font-mono text-[9.5px] tracking-[0.22em] uppercase"
                                style={{ color: 'var(--phase-text-secondary)' }}
                            >
                                Integrated Operating Picture
                            </span>
                        </div>
                        <div
                            className="hidden sm:flex items-center gap-4 font-mono text-[9px] tracking-[0.18em] uppercase"
                            style={{ color: 'var(--phase-text-muted)' }}
                        >
                            <span>63 Countries</span>
                            <span style={{ color: 'var(--phase-accent)' }}>SYNC <PanelClock /></span>
                        </div>
                    </div>

                    <div
                        className="grid grid-cols-1 md:grid-cols-12 gap-0 divide-y md:divide-y-0 md:divide-x transition-colors duration-[600ms]"
                        style={{ borderColor: 'var(--phase-window-border)' }}
                    >
                        {/* Left: agent query/answer */}
                        <div className="md:col-span-4 p-5 sm:p-6" style={{ borderColor: 'var(--phase-window-border)' }}>
                            <p className="label-caps mb-4 text-[9.5px]">Agent Query</p>
                            <div className="space-y-3">
                                <div
                                    className="rounded-[4px] px-3.5 py-2.5 transition-all duration-[600ms]"
                                    style={{
                                        background: 'color-mix(in srgb, var(--phase-accent) 12%, transparent)',
                                        border: '1px solid color-mix(in srgb, var(--phase-accent) 28%, transparent)',
                                    }}
                                >
                                    <p className="text-[12.5px] font-medium" style={{ color: 'var(--phase-accent)' }}>
                                        &ldquo;What&apos;s exposed if the Red Sea closes?&rdquo;
                                    </p>
                                </div>
                                <div
                                    className="rounded-[4px] px-3.5 py-2.5 transition-all duration-[600ms]"
                                    style={{
                                        background: 'color-mix(in srgb, var(--phase-text) 4%, transparent)',
                                        border: '1px solid var(--phase-border)',
                                    }}
                                >
                                    <p className="text-[12.5px] leading-relaxed phase-text-secondary">
                                        Closing Bab-el-Mandeb strands{' '}
                                        <span className="font-mono font-semibold phase-text">$1.39T/yr</span> of cargo,
                                        forces a <span className="font-mono phase-text">+12-day</span> Cape reroute,
                                        and severs the grain corridor feeding Sudan and Yemen.
                                    </p>
                                </div>
                                <div className="flex items-center gap-2 pt-1">
                                    <span className="w-1 h-1 rounded-full" style={{ background: 'var(--phase-accent)' }} />
                                    <span className="font-mono text-[8.5px] tracking-[0.2em] uppercase phase-text-muted">
                                        Reasoned over 19 trade lanes · 11 chokepoints
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* Center: globe wireframe */}
                        <div className="md:col-span-4 p-6 flex flex-col items-center justify-center min-h-[260px]" style={{ borderColor: 'var(--phase-window-border)' }}>
                            <motion.svg
                                animate={{ rotate: 360 }}
                                transition={{ duration: 90, repeat: Infinity, ease: 'linear' }}
                                viewBox="0 0 200 200" className="w-44 h-44"
                            >
                                <circle cx="100" cy="100" r="78" stroke="var(--phase-accent)" strokeWidth="0.6" fill="none" opacity="0.55" />
                                <ellipse cx="100" cy="100" rx="78" ry="30" stroke="var(--phase-accent)" strokeWidth="0.4" fill="none" opacity="0.4" />
                                <ellipse cx="100" cy="100" rx="30" ry="78" stroke="var(--phase-accent)" strokeWidth="0.4" fill="none" opacity="0.4" />
                                <ellipse cx="100" cy="100" rx="56" ry="78" stroke="var(--phase-accent-secondary)" strokeWidth="0.3" fill="none" opacity="0.3" transform="rotate(25 100 100)" />
                                <circle cx="100" cy="100" r="78" stroke="var(--phase-accent)" strokeWidth="0.3" fill="none" strokeDasharray="1 5" opacity="0.5" />

                                <motion.circle animate={{ opacity: [0.3, 0.9, 0.3] }} transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }} cx="80" cy="72" r="3.2" fill="#e76a6e" />
                                <motion.circle animate={{ opacity: [0.3, 0.9, 0.3] }} transition={{ duration: 2.5, delay: 0.5, repeat: Infinity, ease: 'easeInOut' }} cx="118" cy="88" r="2.6" fill="#ec9358" />
                                <motion.circle animate={{ opacity: [0.2, 0.7, 0.2] }} transition={{ duration: 3, delay: 1, repeat: Infinity, ease: 'easeInOut' }} cx="95" cy="118" r="3" fill="var(--phase-accent)" />
                                <motion.circle animate={{ opacity: [0.2, 0.7, 0.2] }} transition={{ duration: 2.8, delay: 0.3, repeat: Infinity, ease: 'easeInOut' }} cx="128" cy="118" r="2.2" fill="#72ca9b" />
                            </motion.svg>
                            <p className="font-mono text-[8.5px] tracking-[0.24em] uppercase mt-3 phase-text-muted">
                                Live Intelligence Globe
                            </p>
                        </div>

                        {/* Right: Composite Threat Index */}
                        <div className="md:col-span-4 p-5 sm:p-6" style={{ borderColor: 'var(--phase-window-border)' }}>
                            <div className="flex items-center justify-between mb-4">
                                <p className="label-caps text-[9.5px]">Composite Threat Index</p>
                                <span className="font-mono text-[8.5px] uppercase tracking-[0.16em] phase-text-muted">2026</span>
                            </div>
                            <div className="space-y-0">
                                {THREAT_ROWS.map((row) => (
                                    <div
                                        key={row.iso}
                                        className="flex items-center justify-between py-2 border-b last:border-0 transition-colors duration-[600ms]"
                                        style={{ borderColor: 'var(--phase-border)' }}
                                    >
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: row.color }} />
                                            <span className="text-[12.5px] font-medium phase-text truncate">{row.country}</span>
                                            <span className="font-mono text-[9px] phase-text-muted tracking-wider">{row.iso}</span>
                                        </div>
                                        <div className="flex items-center gap-3 flex-shrink-0">
                                            <span
                                                className="font-mono text-[8.5px] tracking-[0.12em] uppercase px-1.5 py-0.5 rounded-[2px]"
                                                style={{ color: row.color, background: `color-mix(in srgb, ${row.color} 14%, transparent)` }}
                                            >
                                                {row.band}
                                            </span>
                                            <span className="font-mono text-[13px] font-semibold tabular-nums phase-text">{row.score}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </motion.div>
        </section>
    );
}
