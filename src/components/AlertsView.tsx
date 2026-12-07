import React, { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';
import { buildWhatsAppDeepLink, fetchWhatsAppWebhookEvents } from '../services/aiService';
import type {
  AlertLog,
  BackendHealth,
  UserPreferences,
  WhatsAppConfig,
  WhatsAppPreviewMessage,
  WhatsAppWebhookEvent,
} from '../types/mailbridge';

interface AlertsViewProps {
  backendHealth: BackendHealth | null;
  whatsappConfig: WhatsAppConfig | null;
  preferences: UserPreferences | null;
  alerts: AlertLog[];
  whatsappPreviewMessages: WhatsAppPreviewMessage[];
  generatingDigest: boolean;
  onSaveWhatsApp: (phone: string, optIn: boolean) => Promise<{
    configured: boolean;
    status: string;
    error?: string;
  }>;
  onSendDailyDigest: () => Promise<{
    headline: string;
    whatsappDigest: string;
    status: 'sent' | 'unconfigured' | 'failed' | 'preview';
    error?: string;
  }>;
  onSimulateWhatsAppCommand: (commandText: string) => Promise<void>;
  onTestPushNotification: () => Promise<void>;
  onSendTestWhatsApp: () => Promise<{
    configured: boolean;
    status: string;
    error?: string;
  }>;
}

export const AlertsView: React.FC<AlertsViewProps> = ({
  backendHealth,
  whatsappConfig,
  preferences,
  alerts,
  whatsappPreviewMessages,
  generatingDigest,
  onSaveWhatsApp,
  onSendDailyDigest,
  onSimulateWhatsAppCommand,
  onTestPushNotification,
  onSendTestWhatsApp,
}) => {
  const [phone, setPhone] = useState(whatsappConfig?.phoneNumber ?? '');
  const [optIn, setOptIn] = useState(whatsappConfig?.optInGranted ?? false);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cmdInput, setCmdInput] = useState('');
  const [cmdBusy, setCmdBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [webhookEvents, setWebhookEvents] = useState<WhatsAppWebhookEvent[]>([]);

  const refreshWebhookEvents = async () => {
    try {
      const events = await fetchWhatsAppWebhookEvents();
      setWebhookEvents(events);
    } catch {
      // Ignore transient polling failures
    }
  };

  useEffect(() => {
    refreshWebhookEvents();
  }, []);

  const handleCommand = async (raw: string) => {
    if (!raw.trim()) return;
    setCmdBusy(true);
    try {
      await onSimulateWhatsAppCommand(raw);
      setCmdInput('');
    } finally {
      setCmdBusy(false);
    }
  };

  const handleVerifyAndSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusFeedback(null);
    try {
      const res = await onSaveWhatsApp(phone, optIn);
      setStatusFeedback(
        res.status === 'verified'
          ? 'Phone number verified through Meta WhatsApp Business Cloud API.'
          : res.error ||
              'Preferences saved. Official WhatsApp delivery requires backend Meta Cloud API credentials.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleTestWhatsApp = async () => {
    setBusy(true);
    setStatusFeedback(null);
    try {
      const res = await onSendTestWhatsApp();
      setStatusFeedback(
        res.status === 'sent'
          ? 'Test urgent alert delivered via Meta WhatsApp Business Cloud API.'
          : res.error || 'WhatsApp delivery did not execute because credentials are not configured.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* WhatsApp Business Cloud API Configuration */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-[#174EA6] dark:text-[#00BCD4]" />
                WhatsApp Business Cloud Alerts
              </h1>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Urgent alerts originate from MailBridge AI’s official business sender. Your
                personal WhatsApp account is never connected.
              </p>
            </div>
            <span
              className={`text-xs font-semibold whitespace-nowrap ${
                backendHealth?.whatsappConfigured
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {backendHealth?.whatsappConfigured ? 'API Configured' : 'API Unconfigured'}
            </span>
          </div>

          {!backendHealth?.whatsappConfigured && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs leading-relaxed text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
              <div className="flex items-center gap-2 font-semibold">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>Meta Cloud API Credentials Required</span>
              </div>
              <p className="mt-1.5">
                Live WhatsApp delivery is disabled until <span className="font-mono">WHATSAPP_ACCESS_TOKEN</span> and{' '}
                <span className="font-mono">WHATSAPP_PHONE_NUMBER_ID</span> are added to backend
                secrets. MailBridge AI will never pretend a message was sent when the API is
                unconfigured.
              </p>
            </div>
          )}

          <form onSubmit={handleVerifyAndSave} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Recipient WhatsApp number (E.164)
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+14155552671"
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 outline-none focus:border-[#174EA6] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={optIn}
                onChange={(e) => setOptIn(e.target.checked)}
                className="mt-1 h-4 w-4 rounded accent-[#174EA6]"
              />
              <span className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Enable opt-in WhatsApp notifications for qualifying urgent emails (respecting quiet
                hours {preferences?.quietHoursEnabled ? `${preferences.quietHoursStart}–${preferences.quietHoursEnd}` : 'currently off'}).
              </span>
            </label>

            {statusFeedback && (
              <p className="text-xs font-medium text-[#174EA6] dark:text-[#00BCD4]">
                {statusFeedback}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] rounded-xl bg-[#174EA6] px-4 py-2 text-sm font-semibold text-white hover:bg-[#133f87] disabled:opacity-60"
              >
                {busy ? 'Verifying...' : 'Save & Verify Number'}
              </button>
              <button
                type="button"
                onClick={handleTestWhatsApp}
                disabled={busy || !optIn || !phone}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Send className="h-4 w-4" />
                Send Test WhatsApp Alert
              </button>
              <button
                type="button"
                onClick={async () => {
                  setStatusFeedback(null);
                  try {
                    const res = await onSendDailyDigest();
                    setStatusFeedback(
                      res.status === 'sent'
                        ? 'Daily Gemini WhatsApp digest sent via Meta Cloud API.'
                        : res.error || 'Daily Gemini WhatsApp digest generated in Preview below.'
                    );
                  } catch (err) {
                    setStatusFeedback(
                      err instanceof Error ? err.message : 'Unable to generate daily digest.'
                    );
                  }
                }}
                disabled={busy || generatingDigest}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <MessageSquare className="h-4 w-4" />
                {generatingDigest ? 'Generating Digest...' : 'Send Daily Digest'}
              </button>
            </div>
          </form>

          {/* Interactive WhatsApp Chat Preview & Command Tester */}
          <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Live WhatsApp Summary Bridge & Interactive Thread
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Real Gemini email summaries & digests appear here—copy, launch in WhatsApp, or test two-way replies.
                </p>
              </div>
              <button
                type="button"
                onClick={refreshWebhookEvents}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RefreshCw className="h-3 w-3" />
                Sync Webhook
              </button>
            </div>

            <div className="mt-3 rounded-2xl border border-emerald-200/70 bg-[#EFEAE2] p-3.5 dark:border-emerald-900/40 dark:bg-slate-950 space-y-2.5 max-h-[340px] overflow-y-auto">
              {whatsappPreviewMessages.length === 0 ? (
                <div className="rounded-xl bg-white p-3.5 text-xs text-slate-600 shadow-xs dark:bg-slate-900 dark:text-slate-300">
                  <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                    MailBridge AI · Ready
                  </p>
                  <p className="mt-1">
                    Click <strong>Send to WhatsApp</strong> on any analyzed email in Inbox, or click{' '}
                    <strong>Send Daily Digest</strong> above to preview and deliver your Gemini summary.
                  </p>
                </div>
              ) : (
                whatsappPreviewMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${
                      msg.direction === 'inbound' ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    <div
                      className={`max-w-[90%] rounded-xl p-3 text-xs shadow-xs ${
                        msg.direction === 'inbound'
                          ? 'bg-[#D9FDD3] text-slate-900 dark:bg-emerald-900/60 dark:text-slate-100'
                          : 'bg-white text-slate-800 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-semibold text-[11px] text-emerald-800 dark:text-emerald-400">
                          {msg.title}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {new Date(msg.timestampIso).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <pre className="mt-1.5 whitespace-pre-wrap font-sans text-xs leading-relaxed">
                        {msg.text}
                      </pre>
                      {msg.direction === 'outbound' && (
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                          <span className="text-[10px] uppercase tracking-wide text-slate-400">
                            {msg.status}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(msg.text);
                                setCopiedId(msg.id);
                                setTimeout(() => setCopiedId(null), 1500);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                            >
                              {copiedId === msg.id ? (
                                <Check className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              {copiedId === msg.id ? 'Copied' : 'Copy'}
                            </button>
                            <a
                              href={buildWhatsAppDeepLink(phone, msg.text)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                            >
                              Open WhatsApp
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {(['DIGEST', 'DRAFT', 'STATUS', 'HELP', 'STOP'] as const).map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={cmdBusy}
                  onClick={() => handleCommand(chip)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {chip}
                </button>
              ))}
            </div>

            <div className="mt-2 flex gap-2">
              <input
                type="text"
                value={cmdInput}
                onChange={(e) => setCmdInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleCommand(cmdInput);
                  }
                }}
                placeholder="Simulate a WhatsApp reply (e.g. DIGEST, DRAFT, STATUS, HELP)..."
                className="flex-1 min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none focus:border-[#174EA6] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
              <button
                type="button"
                disabled={cmdBusy || !cmdInput.trim()}
                onClick={() => handleCommand(cmdInput)}
                className="min-h-[40px] rounded-xl bg-[#174EA6] px-4 text-xs font-semibold text-white hover:bg-[#133f87] disabled:opacity-50"
              >
                {cmdBusy ? '...' : 'Reply'}
              </button>
            </div>

            {webhookEvents.length > 0 && (
              <div className="mt-4 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Recent Meta Webhook Events ({webhookEvents.length})
                </p>
                <div className="mt-2 space-y-1.5 max-h-28 overflow-y-auto text-[11px] text-slate-600 dark:text-slate-400">
                  {webhookEvents.slice(0, 5).map((ev) => (
                    <div key={ev.id} className="flex items-center justify-between gap-2">
                      <span className="truncate">
                        <strong className="uppercase">{ev.kind}</strong> · {ev.fromOrRecipient}:{' '}
                        {ev.textOrStatus}
                      </span>
                      <span className="font-mono shrink-0">
                        {new Date(ev.receivedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Mobile Push + Real-Time Monitoring Architecture */}
        <div className="lg:col-span-5 space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Smartphone className="h-5 w-5 text-[#174EA6] dark:text-[#00BCD4]" />
              Mobile Push & FCM Pipeline
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              On Android, MailBridge AI receives Firebase Cloud Messaging (FCM) high-priority pushes
              triggered by Gmail Pub/Sub watch events. In this browser preview, you can test local
              desktop/mobile push notifications directly.
            </p>

            <button
              type="button"
              onClick={onTestPushNotification}
              className="mt-4 w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Bell className="h-4 w-4" />
              Test Urgent Push Notification
            </button>

            <div className="mt-5 space-y-2.5 border-t border-slate-100 pt-4 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Duplicate alert prevention keyed by Gmail messageId</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Webhook endpoint active at <span className="font-mono">/api/gmail/watch-webhook</span></span>
              </div>
              <div className="flex items-center gap-2">
                <Code2 className="h-4 w-4 text-[#174EA6] dark:text-[#00BCD4] shrink-0" />
                <span>Native Android Kotlin / Compose source included in <span className="font-mono">/android</span></span>
              </div>
            </div>
          </section>

          {/* Delivery Status Log */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-bold text-slate-900 dark:text-white border-b border-slate-100 pb-3 dark:border-slate-800">
              Alert Delivery Log ({alerts.length})
            </h2>

            {alerts.length === 0 ? (
              <p className="py-6 text-xs text-slate-500 dark:text-slate-400">
                No notification deliveries logged yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[340px] overflow-y-auto">
                {alerts.map((log) => (
                  <div key={log.id || `${log.messageId}_${log.channel}`} className="py-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-200 capitalize">
                        {log.channel} · {log.status.replace(/_/g, ' ')}
                      </span>
                      <span className="font-mono text-slate-400 tabular-nums">
                        {log.createdAtIso
                          ? new Date(log.createdAtIso).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : 'Now'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-medium text-slate-700 dark:text-slate-300 line-clamp-1">
                      {log.title}
                    </p>
                    {log.errorDetail && (
                      <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
                        {log.errorDetail}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
