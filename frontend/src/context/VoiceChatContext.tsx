'use client';

import React, { createContext, useContext, useState, useCallback, useEffect, useRef, ReactNode } from 'react';
import { useConversation } from '@elevenlabs/react';
import { useRouter } from 'next/navigation';
import { useGlobeContext } from '@/context/GlobeContext';
import { generateReport, getPredictiveRisks } from '@/lib/api';
import { pushActivity, resolveActivity } from '@/components/Globe/AgentActivityFeed';

const AGENT_ID = process.env.NEXT_PUBLIC_ELEVENLABS_AGENT_ID || 'agent_1201khzd23t9fsaramppkhnftan0';

declare global {
  interface Window {
    sendAgentText?: (text: string) => void;
  }
}

type VoiceChatContextValue = {
  sendTextToAgent: (text: string) => Promise<void>;
  textInput: string;
  setTextInput: (v: string) => void;
  textError: string | null;
  hasStarted: boolean;
  isSpacePressed: boolean;
  isSpeaking: boolean;
  status: string;
  isVoiceActive: boolean;
  startVoiceSession: () => Promise<void>;
};

const VoiceChatContext = createContext<VoiceChatContextValue | null>(null);

export function VoiceAgentProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [textInput, setTextInput] = useState('');
  const [textError, setTextError] = useState<string | null>(null);
  const { setFlyToCoordinates, setComparisonData, setViewMode, setGenieChartData, setAskResult, setSelectedCountry, setIsSpotlightActive, setFilters, setPredictiveRisks, nearestSpotlightIso, selectedCountry, comparisonData } = useGlobeContext();
  const conversationRef = useRef<ReturnType<typeof useConversation> | null>(null);

  const globeStateRef = useRef({ selectedCountry, comparisonData });
  const lastNavigatedIso3Ref = useRef<string | null>(null);
  const nearestSpotlightIsoRef = useRef<string | null>(nearestSpotlightIso);
  useEffect(() => {
    globeStateRef.current = { selectedCountry, comparisonData };
    nearestSpotlightIsoRef.current = nearestSpotlightIso;
  }, [selectedCountry, comparisonData, nearestSpotlightIso]);

  const conversation = useConversation({
    onConnect: () => console.log('VoiceAgent connected'),
    onDisconnect: () => {
      console.log('VoiceAgent disconnected');
      setHasStarted(false);
    },
    onError: (error) => console.error('VoiceAgent error:', error),
    micMuted: !isSpacePressed,
    clientTools: {
      show_location_on_globe: (parameters: { lat: number; lng: number; iso3?: string }) => {
        const aid = pushActivity('show_location_on_globe', 'Flying to location', parameters.iso3 ?? `${parameters.lat.toFixed(1)}, ${parameters.lng.toFixed(1)}`);
        setFlyToCoordinates({
          lat: parameters.lat,
          lng: parameters.lng,
          altitude: 1.5,
        });
        if (parameters.iso3) {
          lastNavigatedIso3Ref.current = parameters.iso3;
          setSelectedCountry(parameters.iso3);
          setIsSpotlightActive(true);
        }
        resolveActivity(aid, 'done', parameters.iso3 ? `Focused on ${parameters.iso3}` : undefined);
        return 'Successfully moved the globe.';
      },
      change_view_mode: (parameters: { mode: 'severity' | 'threat' | 'funding-gap' | 'anomalies' | 'reallocation' }) => {
        const modeLabels: Record<string, string> = { severity: 'Severity', threat: 'Threat Index', 'funding-gap': 'Funding Gap', anomalies: 'Overlooked', reallocation: 'Capital Flows' };
        const aid = pushActivity('change_view_mode', 'Switching view mode', modeLabels[parameters.mode] ?? parameters.mode);
        setViewMode(parameters.mode);
        resolveActivity(aid, 'done');
        return `Successfully changed the view mode to ${parameters.mode}.`;
      },
      show_capital_flows: async () => {
        // Switch the globe to Capital Flows and give the agent a grounded
        // summary of the proposals to narrate. The agent can describe the
        // transfers but can never approve them (HITL is analyst-only).
        const aid = pushActivity('show_capital_flows', 'Showing capital flows', 'Decision Center proposals');
        setViewMode('reallocation');
        try {
          const resp = await fetch(
            `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'}/api/reallocation/proposals`
          );
          if (!resp.ok) {
            resolveActivity(aid, 'done', 'Mode switched (summary unavailable)');
            return 'Capital Flows mode is now showing on the globe.';
          }
          const data = await resp.json();
          const live = (data.proposals ?? []).filter((p: { status: string }) => p.status !== 'rejected');
          const fmt = (v: number) => (v >= 1e9 ? `$${(v / 1e9).toFixed(1)} billion` : `$${(v / 1e6).toFixed(1)} million`);
          const total = live.reduce((s: number, p: { amount_usd: number }) => s + (p.amount_usd ?? 0), 0);
          const top = live.slice(0, 3).map(
            (p: { donor: { country: string }; recipient: { country: string }; amount_usd: number; status: string }) =>
              `${fmt(p.amount_usd)} from ${p.donor.country} to ${p.recipient.country} (${p.status})`
          ).join('; ');
          resolveActivity(aid, 'done', `${live.length} transfers shown`);
          return `Capital Flows mode is live on the globe. ${live.length} proposed transfers totaling ${fmt(total)}, equity score ${data.equity_score_before} rising to ${data.equity_score_after}. Largest: ${top}. Approval happens only in the Decision Center, by a human.`;
        } catch {
          resolveActivity(aid, 'done', 'Mode switched (summary unavailable)');
          return 'Capital Flows mode is now showing on the globe.';
        }
      },
      summarize_reallocation_proposals: async () => {
        const aid = pushActivity('summarize_reallocation_proposals', 'Reading proposal queue', 'Decision Center');
        try {
          const resp = await fetch(
            `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'}/api/reallocation/proposals`
          );
          if (!resp.ok) {
            resolveActivity(aid, 'error', `HTTP ${resp.status}`);
            return `Could not read the proposal queue: HTTP ${resp.status}`;
          }
          const data = await resp.json();
          const lines = (data.proposals ?? []).map(
            (p: { proposal_id: string; status: string; amount_usd: number; donor: { country: string }; recipient: { country: string; severity: number | null } }) =>
              `${p.proposal_id}: $${((p.amount_usd ?? 0) / 1e6).toFixed(1)}M ${p.donor.country} -> ${p.recipient.country} (severity ${p.recipient.severity ?? 'n/a'}, ${p.status})`
          );
          resolveActivity(aid, 'done', `${lines.length} proposals`);
          return `Cycle ${data.year}, equity ${data.equity_score_before} -> ${data.equity_score_after}. ${lines.join('. ')}. Remind the user: only an analyst can approve or reject, in the Decision Center.`;
        } catch (err) {
          resolveActivity(aid, 'error', err instanceof Error ? err.message : 'Failed');
          return `Could not read the proposal queue: ${err instanceof Error ? err.message : String(err)}`;
        }
      },
      open_decision_center: () => {
        const aid = pushActivity('open_decision_center', 'Opening Decision Center', '/operations');
        resolveActivity(aid, 'done');
        window.location.assign('/operations');
        return 'Opening the Decision Center now.';
      },
      compare_countries: (parameters: {
        sourceIso: string;
        targetIso: string;
        sourceLat: number;
        sourceLng: number;
        targetLat: number;
        targetLng: number;
        sourceStats: { mismatch: number; peopleInNeed: number; risk: number; severity: number; gap: number };
        targetStats: { mismatch: number; peopleInNeed: number; risk: number; severity: number; gap: number };
      }) => {
        const aid = pushActivity('compare_countries', 'Comparing countries', `${parameters.sourceIso} vs ${parameters.targetIso}`);
        setFlyToCoordinates({
          lat: parameters.sourceLat,
          lng: parameters.sourceLng,
          altitude: 2.0,
        });
        setComparisonData({
          sourceIso: parameters.sourceIso,
          targetIso: parameters.targetIso,
          sourceLat: parameters.sourceLat,
          sourceLng: parameters.sourceLng,
          targetLat: parameters.targetLat,
          targetLng: parameters.targetLng,
          sourceStats: parameters.sourceStats,
          targetStats: parameters.targetStats,
        });
        resolveActivity(aid, 'done');
        return 'Successfully compared the countries. The user can now see the visualization.';
      },
      query_data: async (parameters: { question: string }) => {
        const aid = pushActivity('query_data', 'Querying Databricks', parameters.question);
        try {
          const resp = await fetch(
            `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'}/api/ask`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ question: parameters.question }),
            }
          );
          if (!resp.ok) {
            resolveActivity(aid, 'error', `HTTP ${resp.status}`);
            return `Query failed: HTTP ${resp.status}`;
          }
          const data = await resp.json();
          setGenieChartData(null);
          setAskResult({
            question: parameters.question,
            answer: data.answer ?? '',
            sources: data.sources ?? [],
          });
          resolveActivity(aid, 'done', 'Answer displayed');
          return data.answer ?? 'Query completed. Results are displayed on screen.';
        } catch (err) {
          resolveActivity(aid, 'error', err instanceof Error ? err.message : 'Failed');
          return `Query failed: ${err instanceof Error ? err.message : String(err)}`;
        }
      },
      generate_report: async (parameters: { scope?: 'global' | 'country'; iso3?: string }) => {
        const aid = pushActivity('generate_report', 'Generating PDF report', parameters.iso3 ?? 'Global');
        let scope = parameters.scope ?? 'global';
        let iso3 = parameters.iso3;

        if (!iso3) {
          const currentSelected = globeStateRef.current.selectedCountry;
          const currentComparison = globeStateRef.current.comparisonData;

          if (currentSelected) {
            iso3 = currentSelected;
            scope = 'country';
          } else if (currentComparison) {
            iso3 = currentComparison.sourceIso;
            scope = 'country';
          } else if (lastNavigatedIso3Ref.current) {
            iso3 = lastNavigatedIso3Ref.current;
            scope = 'country';
          } else if (nearestSpotlightIsoRef.current) {
            // Use the nearest country to where the globe camera was last directed
            iso3 = nearestSpotlightIsoRef.current;
            scope = 'country';
          }
        }

        generateReport(scope as 'global' | 'country', iso3)
          .then(() => resolveActivity(aid, 'done', `${scope} report downloading`))
          .catch((err) => {
            resolveActivity(aid, 'error', 'Generation failed');
            console.error('Report generation failed:', err);
          });
        return `Generating a ${scope} PDF report now. It will download automatically in a moment.`;
      },
      set_time_period: (parameters: { year?: number; month?: number }) => {
        const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

        // Year is optional. If provided, validate it.
        if (parameters.year != null && (parameters.year < 2022 || parameters.year > 2026)) {
          return 'Year must be between 2022 and 2026.';
        }

        // Month is optional. If provided, validate it.
        if (parameters.month != null && (parameters.month < 1 || parameters.month > 12)) {
          return 'Month must be between 1 and 12.';
        }

        if (parameters.year == null && parameters.month == null) {
          return 'No date parameters provided.';
        }

        const aid = pushActivity('set_time_period', 'Changing time period',
          parameters.month != null
            ? `${MONTH_NAMES[parameters.month - 1]}${parameters.year ? ` ${parameters.year}` : ''}`
            : String(parameters.year)
        );

        setFilters(f => ({
          ...f,
          year: parameters.year ?? f.year,
          month: parameters.month ?? f.month,
        }));

        const label = parameters.month != null
          ? `${MONTH_NAMES[parameters.month - 1]}${parameters.year ? ` ${parameters.year}` : ''}`
          : String(parameters.year);

        resolveActivity(aid, 'done', label);
        return `Changed to ${label}`;
      },
      run_predictive_scan: async () => {
        const aid = pushActivity('run_predictive_scan', 'Running intelligence scan', 'Future anomalies');
        setViewMode('predictive-risks');
        try {
          const data = await getPredictiveRisks();
          setPredictiveRisks(data.risks);

          if (data.risks && data.risks.length > 0) {
            const topRisk = data.risks.reduce((prev, current) =>
              (prev.confidence_score > current.confidence_score) ? prev : current
            );

            resolveActivity(aid, 'done', topRisk.country_name);
            return `I have performed a predictive intelligence scan using the Actian Vector DB. The most significant anomaly identified is in ${topRisk.country_name}, where ${topRisk.risk_title} is projected with a confidence of ${Math.round(topRisk.confidence_score * 100)} percent. ${topRisk.risk_description}`;
          } else {
            resolveActivity(aid, 'done', 'No risks found');
            return "Scan complete. Our predictive models do not currently identify any significant future anomalies.";
          }
        } catch (error) {
          console.error('Predictive scan failed:', error);
          resolveActivity(aid, 'error', 'Analysis failed');
          return "I apologize, but I encountered an error while accessing the predictive models.";
        }
      },
      reset_view: (parameters: {}) => {
        const aid = pushActivity('reset_view', 'Resetting view');
        setViewMode('severity');
        setComparisonData(null);
        setGenieChartData(null);
        setAskResult(null);
        setSelectedCountry(null);
        setIsSpotlightActive(false);
        lastNavigatedIso3Ref.current = null;
        setFlyToCoordinates(null);
        resolveActivity(aid, 'done');
        return 'Successfully reset the globe view to default.';
      },
      navigate_to_page: (parameters: any) => {
        const page = typeof parameters === 'string' ? parameters : parameters.page;
        const aid = pushActivity('navigate_to_page', 'Navigating', page);
        const routes: Record<string, string> = {
          globe: '/globe', synthesis: '/synthesis', network: '/network',
          operations: '/operations', analytics: '/dashboard', dashboard: '/dashboard',
        };
        const target = routes[page] ?? '/dashboard';
        router.push(target);
        resolveActivity(aid, 'done');
        return `Successfully navigated to the ${page}.`;
      },
      assess_threat: async (parameters: { iso3: string }) => {
        // Fuse the synthesizer's Composite Threat Index for one country and
        // narrate it; switch the globe to Threat mode and focus the country.
        const iso3 = (parameters.iso3 || '').toUpperCase();
        const aid = pushActivity('assess_threat', 'Synthesizing threat assessment', iso3);
        setViewMode('threat');
        try {
          const base = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
          const resp = await fetch(`${base}/api/intel/brief?iso3=${iso3}`);
          if (!resp.ok) {
            resolveActivity(aid, 'error', `HTTP ${resp.status}`);
            return `No threat profile is available for ${iso3}.`;
          }
          const d = await resp.json();
          if (d.iso3) {
            lastNavigatedIso3Ref.current = d.iso3;
            setSelectedCountry(d.iso3);
            setIsSpotlightActive(true);
          }
          const s = d.signals;
          resolveActivity(aid, 'done', `${d.band} · CTI ${d.cti.toFixed(2)}`);
          return `${d.country} has a Composite Threat Index of ${d.cti.toFixed(2)}, band ${d.band}. ${d.headline} The five fused signals are: severity ${s.severity.toFixed(2)}, funding deficit ${s.funding_deficit.toFixed(2)}, attention deficit ${s.attention_deficit.toFixed(2)}, conflict ${s.conflict.toFixed(2)}, and maritime exposure ${s.maritime.toFixed(2)}.`;
        } catch (err) {
          resolveActivity(aid, 'error', err instanceof Error ? err.message : 'Failed');
          return `Could not synthesize a threat assessment for ${iso3}.`;
        }
      },
      simulate_disruption: async (parameters: { chokepoints: string[] | string }) => {
        // Run the trade-disruption synthesizer and narrate the cascade.
        const ids = Array.isArray(parameters.chokepoints)
          ? parameters.chokepoints
          : String(parameters.chokepoints).split(',').map((s) => s.trim());
        const aid = pushActivity('simulate_disruption', 'Cascading chokepoint closure', ids.join(', '));
        try {
          const base = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
          const resp = await fetch(`${base}/api/intel/scenario?close=${ids.join(',')}`);
          if (!resp.ok) {
            resolveActivity(aid, 'error', `HTTP ${resp.status}`);
            return `Could not run the disruption scenario.`;
          }
          const d = await resp.json();
          const food = (d.food_security_exposed ?? []).slice(0, 3).map((f: { country: string }) => f.country).join(', ');
          resolveActivity(aid, 'done', `${d.band} · impact ${(d.impact_score * 100).toFixed(0)}`);
          const grain = d.grain_corridor_hit
            ? ` It severs the Black Sea grain corridor, cutting food access to ${food}.`
            : '';
          return `Closing ${d.closed.map((c: { name: string }) => c.name).join(' and ')} produces a global impact of ${(d.impact_score * 100).toFixed(0)} out of 100, band ${d.band}. ${(d.total_value_at_risk_usd / 1e12).toFixed(2)} trillion dollars a year of cargo is at risk, with ${(d.value_stranded_usd / 1e12).toFixed(2)} trillion stranded and ${d.oil_removed_mbd} million barrels a day of oil removed.${grain} See the simulator on the Synthesis page for the full cascade.`;
        } catch (err) {
          resolveActivity(aid, 'error', err instanceof Error ? err.message : 'Failed');
          return `Could not run the disruption scenario.`;
        }
      },
      end_conversation: () => {
        console.log('AI called end_conversation');
        setHasStarted(false);
        return 'Conversation ended.';
      },
    },
  });

  conversationRef.current = conversation;

  useEffect(() => {
    if (!hasStarted && conversation.status === 'connected') {
      conversation.endSession();
    }
  }, [hasStarted, conversation]);

  const startVoiceSession = useCallback(async () => {
    try {
      if (conversation.status === 'connected' || conversation.status === 'connecting') return;
      await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      await conversation.startSession({ agentId: AGENT_ID, connectionType: 'webrtc' });
      setHasStarted(true);
    } catch (err) {
      console.error('Failed to start ElevenLabs session', err);
    }
  }, [conversation]);

  const isVoiceActive = hasStarted && status === 'connected';

  useEffect(() => {
    if (isVoiceActive) {
      document.body.classList.add('hide-cursor');
    } else {
      document.body.classList.remove('hide-cursor');
    }
  }, [isVoiceActive]);

  const startSessionForText = useCallback(async () => {
    try {
      if (conversation.status === 'connected' || conversation.status === 'connecting') return true;
      await conversation.startSession({ agentId: AGENT_ID, connectionType: 'webrtc' });
      setHasStarted(true);
      return true;
    } catch (err) {
      console.error('Failed to start session for text', err);
      return false;
    }
  }, [conversation]);

  const sendTextToAgent = useCallback(
    async (text: string) => {
      setTextError(null);
      const t = text.trim();
      if (!t) return;
      try {
        if (conversation.status !== 'connected') {
          const started = await startSessionForText();
          if (!started) {
            setTextError(
              'Could not connect. Try holding Space and allowing the microphone once, then use this again.'
            );
            return;
          }
        }
        conversation.sendUserMessage(t);
        setTextInput('');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setTextError(msg);
        console.error('sendUserMessage failed', err);
      }
    },
    [conversation, startSessionForText]
  );

  useEffect(() => {
    window.sendAgentText = (text: string) => {
      if (conversationRef.current) sendTextToAgent(text);
      else console.warn('VoiceAgent not ready yet.');
    };
    return () => {
      delete window.sendAgentText;
    };
  }, [sendTextToAgent]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isInput = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';
      if (e.code === 'Space' && !e.repeat && !isInput) {
        e.preventDefault();
        setIsSpacePressed(true);
        if (
          !hasStarted &&
          conversation.status !== 'connected' &&
          conversation.status !== 'connecting'
        ) {
          startVoiceSession();
        }
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setIsSpacePressed(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [hasStarted, conversation.status, startVoiceSession]);

  const value: VoiceChatContextValue = {
    sendTextToAgent,
    textInput,
    setTextInput,
    textError,
    hasStarted,
    isSpacePressed,
    isSpeaking: conversation.isSpeaking ?? false,
    status: conversation.status,
    isVoiceActive,
    startVoiceSession,
  };

  return (
    <VoiceChatContext.Provider value={value}>
      {children}
    </VoiceChatContext.Provider>
  );
}

export function useVoiceChat(): VoiceChatContextValue {
  const ctx = useContext(VoiceChatContext);
  if (!ctx) throw new Error('useVoiceChat must be used within VoiceAgentProvider');
  return ctx;
}
