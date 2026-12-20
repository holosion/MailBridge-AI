import React, { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldAlert,
  Smartphone,
  Workflow,
} from 'lucide-react';
import {
  buildWhatsAppDeepLink,
  downloadMailBridgeVCard,
  downloadN8nWorkflowJson,
  fetchWhatsAppWebhookEvents,
  isValidN8nWebhookUrl,
} from '../services/aiService';
import type {
  AlertLog,
  AutoSendScope,
  BackendHealth,
  N8nWebhookConfig,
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
  callmebotApiKey: string;
  autoSendScope: AutoSendScope;
  n8nConfig: N8nWebhookConfig;
  onSaveN8nConfig: (config: N8nWebhookConfig) => void;
  onTestN8nWebhook: (config: N8nWebhookConfig) => Promise<{
    status: 'sent' | 'failed';
    via: 'proxy' | 'direct';
    error?: string;
  }>;
  onSaveCallMeBotKey: (apiKey: string) => void;
  onChangeAutoSendScope: (scope: AutoSendScope) => void;
  onOpenChatTab: () => void;
  onSaveWhatsApp: (phone: string, optIn: boolean, callmebotKey?: string) => Promise<{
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
  callmebotApiKey,
  autoSendScope,
  n8nConfig,
  onSaveN8nConfig,
  onTestN8nWebhook,
  onSaveCallMeBotKey,
  onChangeAutoSendScope,
  onOpenChatTab,
  onSaveWhatsApp,
  onSendDailyDigest,
  onSimulateWhatsAppCommand,
  onTestPushNotification,
  onSendTestWhatsApp,
}) => {
  const defaultPhone = backendHealth?.defaultWhatsAppPhone || '+256772946768';
  const [phone, setPhone] = useState(whatsappConfig?.phoneNumber || defaultPhone);
  const [optIn, setOptIn] = useState(whatsappConfig?.optInGranted ?? true);
  const [botKeyDraft, setBotKeyDraft] = useState(callmebotApiKey);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cmdInput, setCmdInput] = useState('');
  const [cmdBusy, setCmdBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [webhookEvents, setWebhookEvents] = useState<WhatsAppWebhookEvent[]>([]);
  const [n8nEnabledDraft, setN8nEnabledDraft] = useState(n8nConfig.enabled);
  const [n8nUrlDraft, setN8nUrlDraft] = useState(n8nConfig.webhookUrl);
  const [n8nSecretDraft, setN8nSecretDraft] = useState(n8nConfig.secret || '');
  const [n8nBusy, setN8nBusy] = useState(false);
  const [n8nFeedback, setN8nFeedback] = useState<string | null>(null);

  useEffect(() => {
    setN8nEnabledDraft(n8nConfig.enabled);
    setN8nUrlDraft(n8nConfig.webhookUrl);
    setN8nSecretDraft(n8nConfig.secret || '');
  }, [n8nConfig.enabled, n8nConfig.webhookUrl, n8nConfig.secret]);

  useEffect(() => {
    setPhone(whatsappConfig?.phoneNumber || backendHealth?.defaultWhatsAppPhone || '+256772946768');
    setOptIn(whatsappConfig?.optInGranted ?? true);
  }, [whatsappConfig?.phoneNumber, whatsappConfig?.optInGranted, backendHealth?.defaultWhatsAppPhone]);

  useEffect(() => {
    setBotKeyDraft(callmebotApiKey);
  }, [callmebotApiKey]);

  const hasAutoApi = Boolean(
    backendHealth?.whatsappConfigured || backendHealth?.callmebotConfigured || botKeyDraft.trim()
  );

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
      onSaveCallMeBotKey(botKeyDraft);
      const res = await onSaveWhatsApp(phone, optIn, botKeyDraft);
      setStatusFeedback(
        res.status === 'verified'
          ? 'Phone number verified and ready for live WhatsApp delivery.'
          : res.status === 'disabled'
            ? 'Automatic WhatsApp alerts paused. Self-Chat and MailBridge Chat remain active.'
            : `Saved ${phone} for MailBridge Chat & Self-Chat. ${
                hasAutoApi ? res.error || '' : 'Add a CallMeBot key below or use 1-click Self-Chat.'
              }`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleTestWhatsApp = async () => {
    setBusy(true);
    setStatusFeedback(null);
    try {
      onSaveCallMeBotKey(botKeyDraft);
      const res = await onSendTestWhatsApp();
      setStatusFeedback(
        res.status === 'sent'
          ? 'Test email alert delivered to your WhatsApp!'
          : res.error ||
              'Automatic API key is not set—use "Text Myself Test on WhatsApp" below for instant Self-Chat.'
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
                hasAutoApi
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-[#174EA6] dark:text-[#00BCD4]'
              }`}
            >
              {backendHealth?.whatsappConfigured
                ? 'Meta Cloud Active'
                : botKeyDraft.trim() || backendHealth?.callmebotConfigured
                  ? 'CallMeBot Active'
                  : 'Self-Chat Ready'}
            </span>
          </div>

          {!hasAutoApi && (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs leading-relaxed text-emerald-950 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  Self-Chat Mode Active · Optional Background Auto-Send
                </span>
                <button
                  type="button"
                  onClick={onOpenChatTab}
                  className="font-semibold underline hover:opacity-80"
                >
                  Open MailBridge Chat
                </button>
              </div>
              <p>
                You can text summaries directly to yourself on WhatsApp (<strong>{phone || defaultPhone}</strong>)
                anytime with 1 click, or enable free automatic background delivery via CallMeBot:
              </p>
              <ol className="list-decimal pl-4 space-y-0.5 text-[11px]">
                <li>Add <span className="font-mono">+34 644 71 81 99</span> to your phone contacts as CallMeBot.</li>
                <li>Send <span className="font-mono">I allow callmebot to send me messages</span> to it on WhatsApp.</li>
                <li>Paste the API key you receive below and click <strong>Save &amp; Verify Number</strong>.</li>
              </ol>
            </div>
          )}

          <form onSubmit={handleVerifyAndSave} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Recipient WhatsApp number (E.164)
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+256772946768"
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 outline-none focus:border-[#174EA6] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  CallMeBot API Key (optional, free auto-send)
                </label>
                <input
                  type="password"
                  value={botKeyDraft}
                  onChange={(e) => setBotKeyDraft(e.target.value)}
                  placeholder="Paste CallMeBot apikey"
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 outline-none focus:border-[#174EA6] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/50">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Which analyzed emails auto-send to WhatsApp &amp; Chat?
              </span>
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All Summaries' },
                    { id: 'urgent_only', label: 'Urgent Only' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => onChangeAutoSendScope(mode.id)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                      autoSendScope === mode.id
                        ? 'bg-[#174EA6] text-white dark:bg-[#00BCD4] dark:text-slate-950'
                        : 'bg-white text-slate-600 border border-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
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
                Send Test via API
              </button>
              <a
                href={buildWhatsAppDeepLink(
                  phone || defaultPhone,
                  '*MailBridge AI · Self-Chat Connected*\nEmail summaries from MailBridge AI will be ready to send directly to your WhatsApp inbox.'
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
              >
                <ExternalLink className="h-4 w-4" />
                Text Myself Test on WhatsApp
              </a>
              <button
                type="button"
                onClick={() => downloadMailBridgeVCard(phone || defaultPhone)}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Save Contact (.vcf)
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

          {/* n8n Automation Webhook -> WhatsApp */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Workflow className="h-4 w-4 text-[#174EA6] dark:text-[#00BCD4]" />
                  n8n Webhook → WhatsApp
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Forward analyzed email summaries &amp; daily digests to your n8n workflow to
                  deliver on WhatsApp.
                </p>
              </div>
              <span
                className={`text-xs font-semibold whitespace-nowrap ${
                  n8nConfig.enabled && isValidN8nWebhookUrl(n8nConfig.webhookUrl)
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-400'
                }`}
              >
                {n8nConfig.enabled && isValidN8nWebhookUrl(n8nConfig.webhookUrl)
                  ? 'Connected'
                  : 'Not Configured'}
              </span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const trimmedUrl = n8nUrlDraft.trim();
                if (n8nEnabledDraft && !isValidN8nWebhookUrl(trimmedUrl)) {
                  setN8nFeedback('Please enter a valid https:// (or http://localhost) n8n Webhook URL.');
                  return;
                }
                const next: N8nWebhookConfig = {
                  enabled: n8nEnabledDraft,
                  webhookUrl: trimmedUrl,
                  secret: n8nSecretDraft.trim(),
                };
                onSaveN8nConfig(next);
                setN8nFeedback(
                  next.enabled
                    ? 'n8n webhook saved. Email summaries will now forward to n8n.'
                    : 'n8n forwarding paused (URL saved).'
                );
              }}
              className="mt-4 space-y-3"
            >
              <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={n8nEnabledDraft}
                  onChange={(e) => setN8nEnabledDraft(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#174EA6]"
                />
                <span>Enable automatic n8n forwarding for email summaries</span>
              </label>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  n8n Webhook URL (POST)
                </label>
                <input
                  type="url"
                  value={n8nUrlDraft}
                  onChange={(e) => setN8nUrlDraft(e.target.value)}
                  placeholder="https://your-n8n.app.n8n.cloud/webhook/mailbridge-whatsapp"
                  className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-[#174EA6] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Optional Webhook Secret (<span className="font-mono">X-MailBridge-Secret</span>)
                </label>
                <input
                  type="password"
                  value={n8nSecretDraft}
                  onChange={(e) => setN8nSecretDraft(e.target.value)}
                  placeholder="Optional shared secret header"
                  className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-[#174EA6] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              {n8nFeedback && (
                <p className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {n8nFeedback}
                </p>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="submit"
                  className="min-h-[38px] rounded-xl bg-[#174EA6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#123d84]"
                >
                  Save n8n Config
                </button>
                <button
                  type="button"
                  disabled={n8nBusy || !n8nUrlDraft.trim()}
                  onClick={async () => {
                    const next: N8nWebhookConfig = {
                      enabled: true,
                      webhookUrl: n8nUrlDraft.trim(),
                      secret: n8nSecretDraft.trim(),
                    };
                    setN8nEnabledDraft(true);
                    onSaveN8nConfig(next);
                    setN8nBusy(true);
                    setN8nFeedback(null);
                    try {
                      const res = await onTestN8nWebhook(next);
                      setN8nFeedback(
                        res.status === 'sent'
                          ? `Test summary sent to n8n (${res.via})! Check your n8n executions & WhatsApp.`
                          : res.error || 'Failed to reach n8n webhook.'
                      );
                    } finally {
                      setN8nBusy(false);
                    }
                  }}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Send className="h-3.5 w-3.5" />
                  {n8nBusy ? 'Sending...' : 'Test n8n Webhook'}
                </button>
                <button
                  type="button"
                  onClick={downloadN8nWorkflowJson}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Workflow JSON
                </button>
              </div>
            </form>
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
