'use client';

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Link from 'next/link';

const navLinks = [
    { label: 'PRODUCT', href: '#product' },
    { label: 'USE CASES', href: '#use-cases' },
    { label: 'AGENT', href: '/agent' },
    { label: 'GLOBE', href: '/globe' },
    { label: 'SYNTHESIS', href: '/synthesis' },
    { label: 'OPERATIONS', href: '/operations' },
];

/** Reticle glyph — matches the ops-console wordmark icon. */
function Glyph() {
    return (
        <svg width="22" height="22" viewBox="0 0 18 18" fill="none" aria-hidden style={{ transition: 'all 0.6s ease' }}>
            <rect x="1.5" y="1.5" width="15" height="15" stroke="var(--phase-accent)" strokeWidth="1" />
            <circle cx="9" cy="9" r="3.25" stroke="var(--phase-text)" strokeWidth="1" />
            <circle cx="9" cy="9" r="1" fill="var(--phase-accent)" />
            <path d="M9 0v3M9 15v3M0 9h3M15 9h3" stroke="var(--phase-accent)" strokeWidth="1" />
        </svg>
    );
}

export default function Navbar() {
    const [scrolled, setScrolled] = useState(false);
    const [mobileOpen, setMobileOpen] = useState(false);

    useEffect(() => {
        const onScroll = () => setScrolled(window.scrollY > 10);
        window.addEventListener('scroll', onScroll);
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    return (
        <nav
            className={`fixed top-0 left-0 right-0 z-50 transition-all duration-[600ms] ${scrolled ? 'backdrop-blur-md border-b' : 'bg-transparent border-b border-transparent'
                }`}
            style={{
                backgroundColor: scrolled ? 'var(--phase-nav-bg)' : 'transparent',
                borderColor: scrolled ? 'var(--phase-border)' : 'transparent',
            }}
        >
            <div className="max-w-[1320px] mx-auto px-6 sm:px-8 h-[64px] flex items-center justify-between">
                {/* Logo */}
                <Link href="/" className="flex items-center gap-3">
                    <Glyph />
                    <div className="leading-none">
                        <div
                            className="text-[12.5px] font-bold tracking-[0.2em] uppercase transition-colors duration-[600ms]"
                            style={{ color: 'var(--phase-text)' }}
                        >
                            Crisis Topography
                        </div>
                        <div
                            className="font-mono text-[8px] tracking-[0.3em] uppercase mt-1 transition-colors duration-[600ms]"
                            style={{ color: 'var(--phase-text-muted)' }}
                        >
                            Geospatial Intelligence
                        </div>
                    </div>
                </Link>

                {/* Desktop nav */}
                <div className="hidden lg:flex items-center gap-9">
                    {navLinks.map((link) => (
                        <a
                            key={link.label}
                            href={link.href}
                            className="font-mono text-[10px] font-semibold tracking-[0.18em] transition-colors duration-[600ms]"
                            style={{ color: 'var(--phase-nav-text)' }}
                            onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--phase-nav-text-hover)')}
                            onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--phase-nav-text)')}
                        >
                            {link.label}
                        </a>
                    ))}
                </div>

                {/* Desktop CTA */}
                <div className="hidden lg:flex items-center gap-4">
                    <Link
                        href="/agent"
                        className="inline-flex items-center gap-2 text-[10px] font-bold tracking-[0.18em] uppercase px-5 py-2.5 rounded-[3px] transition-all duration-[600ms]"
                        style={{
                            backgroundColor: 'var(--phase-cta-bg)',
                            color: 'var(--phase-cta-text)',
                        }}
                    >
                        Enter Console
                        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M3 8h10M9 4l4 4-4 4" />
                        </svg>
                    </Link>
                </div>

                {/* Mobile toggle */}
                <button
                    onClick={() => setMobileOpen(!mobileOpen)}
                    className="lg:hidden p-2 transition-colors duration-[600ms]"
                    style={{ color: 'var(--phase-text-secondary)' }}
                    aria-label="Menu"
                >
                    <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5">
                        {mobileOpen ? <path d="M6 6l10 10M16 6L6 16" /> : <path d="M3 6h16M3 11h16M3 16h16" />}
                    </svg>
                </button>
            </div>

            {/* Mobile menu */}
            <AnimatePresence>
                {mobileOpen && (
                    <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="lg:hidden backdrop-blur-xl overflow-hidden"
                        style={{
                            backgroundColor: 'var(--phase-nav-bg)',
                            borderBottom: '1px solid var(--phase-border)',
                        }}
                    >
                        <div className="px-6 py-6 flex flex-col gap-1">
                            {navLinks.map((link) => (
                                <a
                                    key={link.label}
                                    href={link.href}
                                    onClick={() => setMobileOpen(false)}
                                    className="font-mono text-[11px] font-semibold tracking-[0.18em] py-3 transition-colors duration-[600ms]"
                                    style={{ color: 'var(--phase-nav-text)' }}
                                >
                                    {link.label}
                                </a>
                            ))}
                            <Link
                                href="/agent"
                                className="mt-4 text-[10px] font-bold tracking-[0.18em] uppercase text-center px-5 py-3 rounded-[3px] transition-all duration-[600ms]"
                                style={{
                                    backgroundColor: 'var(--phase-cta-bg)',
                                    color: 'var(--phase-cta-text)',
                                }}
                            >
                                Enter Console
                            </Link>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </nav>
    );
}
