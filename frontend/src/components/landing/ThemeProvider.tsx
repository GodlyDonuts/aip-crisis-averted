'use client';

import React, { useEffect, useRef, createContext, useContext, useState } from 'react';

/*
 * Scroll-triggered theme phases — operational palette.
 *
 * We watch which section is in the viewport and update CSS custom properties
 * on <html>.  Every component reads from these variables, so the ENTIRE page
 * shifts together as one cohesive phase.
 *
 * The whole landing now lives in the same cold, charcoal "ops console"
 * language as the live product (Globe / Synthesis / Operations) — Palantir
 * Blueprint dark, a single blue accent, sharp panels, mono numerals.  Instead
 * of a warm color *journey*, the phases breathe through subtle surface
 * deepening + accent shifts, so scrolling feels alive but never leaves the
 * operational frame.  Tokens mirror the --pt-* system in globals.css.
 */

// Phase definitions — all CSS custom properties that change
const PHASES = {
    // Hero — deepest, command-center black-blue
    phase1: {
        '--phase-bg': '#080b10',
        '--phase-bg-surface': '#0e141c',
        '--phase-bg-elevated': '#141b25',
        '--phase-text': '#e9eff6',
        '--phase-text-secondary': '#98a6b5',
        '--phase-text-muted': '#5d6b7a',
        '--phase-border': 'rgba(151, 166, 181, 0.12)',
        '--phase-accent': '#4c90f0',
        '--phase-accent-secondary': '#6c7c91',
        '--phase-nav-bg': 'rgba(8, 11, 16, 0.82)',
        '--phase-nav-text': '#5d6b7a',
        '--phase-nav-text-hover': '#e9eff6',
        '--phase-cta-bg': '#2d72d2',
        '--phase-cta-text': '#ffffff',
        '--phase-window-bg': '#0c1219',
        '--phase-window-border': 'rgba(151, 166, 181, 0.14)',
        '--phase-window-dot': 'rgba(151, 166, 181, 0.22)',
        '--phase-grid-line': 'rgba(151, 166, 181, 0.05)',
    },
    // Tech stack — a half-step lifted
    phase2: {
        '--phase-bg': '#0b0f16',
        '--phase-bg-surface': '#121922',
        '--phase-bg-elevated': '#18212c',
        '--phase-text': '#eef3f9',
        '--phase-text-secondary': '#a3b0bf',
        '--phase-text-muted': '#677482',
        '--phase-border': 'rgba(151, 166, 181, 0.14)',
        '--phase-accent': '#4c90f0',
        '--phase-accent-secondary': '#5fb0c9',
        '--phase-nav-bg': 'rgba(11, 15, 22, 0.82)',
        '--phase-nav-text': '#67748a',
        '--phase-nav-text-hover': '#eef3f9',
        '--phase-cta-bg': '#2d72d2',
        '--phase-cta-text': '#ffffff',
        '--phase-window-bg': '#0f161f',
        '--phase-window-border': 'rgba(151, 166, 181, 0.14)',
        '--phase-window-dot': 'rgba(151, 166, 181, 0.22)',
        '--phase-grid-line': 'rgba(151, 166, 181, 0.05)',
    },
    // Use cases / features — surface tier
    phase3: {
        '--phase-bg': '#0d131b',
        '--phase-bg-surface': '#141c26',
        '--phase-bg-elevated': '#1b2530',
        '--phase-text': '#f0f5fa',
        '--phase-text-secondary': '#a8b4c2',
        '--phase-text-muted': '#6b7889',
        '--phase-border': 'rgba(151, 166, 181, 0.16)',
        '--phase-accent': '#4c90f0',
        '--phase-accent-secondary': '#72ca9b',
        '--phase-nav-bg': 'rgba(13, 19, 27, 0.82)',
        '--phase-nav-text': '#6b7889',
        '--phase-nav-text-hover': '#f0f5fa',
        '--phase-cta-bg': '#2d72d2',
        '--phase-cta-text': '#ffffff',
        '--phase-window-bg': '#111922',
        '--phase-window-border': 'rgba(151, 166, 181, 0.16)',
        '--phase-window-dot': 'rgba(151, 166, 181, 0.24)',
        '--phase-grid-line': 'rgba(151, 166, 181, 0.055)',
    },
    // Footer — settle back toward the deep
    phase4: {
        '--phase-bg': '#090c12',
        '--phase-bg-surface': '#0f151d',
        '--phase-bg-elevated': '#151d27',
        '--phase-text': '#e9eff6',
        '--phase-text-secondary': '#98a6b5',
        '--phase-text-muted': '#5d6b7a',
        '--phase-border': 'rgba(151, 166, 181, 0.12)',
        '--phase-accent': '#4c90f0',
        '--phase-accent-secondary': '#6c7c91',
        '--phase-nav-bg': 'rgba(9, 12, 18, 0.82)',
        '--phase-nav-text': '#5d6b7a',
        '--phase-nav-text-hover': '#e9eff6',
        '--phase-cta-bg': '#2d72d2',
        '--phase-cta-text': '#ffffff',
        '--phase-window-bg': '#0d141c',
        '--phase-window-border': 'rgba(151, 166, 181, 0.12)',
        '--phase-window-dot': 'rgba(151, 166, 181, 0.2)',
        '--phase-grid-line': 'rgba(151, 166, 181, 0.05)',
    },
} as const;

type Phase = keyof typeof PHASES;

interface ThemeContextValue {
    phase: Phase;
    registerSection: (id: string, phase: Phase, ref: React.RefObject<HTMLElement | null>) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
    phase: 'phase1',
    registerSection: () => { },
});

export function useTheme() {
    return useContext(ThemeContext);
}

export default function ThemeProvider({ children }: { children: React.ReactNode }) {
    const [currentPhase, setCurrentPhase] = useState<Phase>('phase1');
    const sectionsRef = useRef<Map<string, { phase: Phase; ref: React.RefObject<HTMLElement | null> }>>(new Map());
    const observerRef = useRef<IntersectionObserver | null>(null);

    const registerSection = (id: string, phase: Phase, ref: React.RefObject<HTMLElement | null>) => {
        sectionsRef.current.set(id, { phase, ref });
    };

    useEffect(() => {
        // Apply CSS custom properties to <html> on phase change
        const root = document.documentElement;
        const vars = PHASES[currentPhase];
        Object.entries(vars).forEach(([prop, value]) => {
            root.style.setProperty(prop, value);
        });
    }, [currentPhase]);

    useEffect(() => {
        // Set initial phase variables
        const root = document.documentElement;
        Object.entries(PHASES.phase1).forEach(([prop, value]) => {
            root.style.setProperty(prop, value);
        });

        // Use IntersectionObserver to detect which section is in view
        // The section whose top edge is closest to the top 40% of viewport wins
        const visibleSections = new Map<string, number>(); // id -> ratio

        observerRef.current = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    const id = entry.target.getAttribute('data-theme-section');
                    if (!id) return;

                    if (entry.isIntersecting) {
                        visibleSections.set(id, entry.intersectionRatio);
                    } else {
                        visibleSections.delete(id);
                    }
                });

                // Find the section that's most visible
                let bestId: string | null = null;
                let bestRatio = 0;

                visibleSections.forEach((ratio, id) => {
                    if (ratio > bestRatio) {
                        bestRatio = ratio;
                        bestId = id;
                    }
                });

                if (bestId) {
                    const section = sectionsRef.current.get(bestId);
                    if (section) {
                        setCurrentPhase(section.phase);
                    }
                }
            },
            {
                threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1],
                rootMargin: '-20% 0px -40% 0px', // Trigger when section enters top 40% of viewport
            }
        );

        // Observe all registered sections after a tick (to let refs populate)
        const timer = setTimeout(() => {
            sectionsRef.current.forEach(({ ref }, id) => {
                if (ref.current) {
                    ref.current.setAttribute('data-theme-section', id);
                    observerRef.current?.observe(ref.current);
                }
            });
        }, 100);

        return () => {
            clearTimeout(timer);
            observerRef.current?.disconnect();
        };
    }, []);

    return (
        <ThemeContext.Provider value={{ phase: currentPhase, registerSection }}>
            {children}
        </ThemeContext.Provider>
    );
}
