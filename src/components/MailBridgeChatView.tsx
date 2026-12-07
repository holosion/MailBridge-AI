import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  ExternalLink,
  MessageSquare,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  buildWhatsAppDeepLink,
  formatBatchSummariesForWhatsApp,
  formatEmailForWhatsApp,
  normalizePhoneInput,
} from '../services/aiService';
import { PriorityIndicator } from './PriorityBadge';
import type {
  BackendHealth,
  EmailInsightRecord,
  EmailMessage,
  WhatsAppPreviewMessage,
} from '../types/mailbridge';

interface MailBridgeChatViewProps {
  backendHealth: BackendHealth | null;
  whatsappPhone: string;
  hasAutoDeliveryApi: boolean;
  emails: EmailMessage[];
  insights: EmailInsightRecord[];
  messages: WhatsAppPreviewMessage[];
  analyzingBatch: boolean;
  generatingDigest: boolean;
  onSendChatMessage: (text: string, sendToWhatsApp: boolean) => Promise<void>;
  onSendDirectToWhatsApp: (text: string, title: string, messageId?: string) => Promise<{
    status: string;
    error?: string;
  }>;
  onPushSummariesToChat: () => Promise<void>;
  onSendDailyDigest: () => Promise<{
    headline: string;
    whatsappDigest: string;
    status: string;
    error?: string;
  }>;
  onClearChat: () => void;
  onOpenEmail: (messageId: string) => void;
  onNavigateToAlerts: () => void;
}

const QUICK_PROMPTS = [
  'Summarize my unread emails',
  'What deadlines do I have?',
  'Draft a reply to the most urgent email',
  'Send a daily briefing to my WhatsApp',
  'HELP',
] as const;

export const MailBridgeChatView: React.FC<MailBridgeChatViewProps> = ({
  backendHealth,
  whatsappPhone,
  hasAutoDeliveryApi,
  emails,
  insights,
  messages,
  analyzingBatch,
  generatingDigest,
  onSendChatMessage,
  onSendDirectToWhatsApp,
  onPushSummariesToChat,
  onSendDailyDigest,
  onClearChat,
  onOpenEmail,
  onNavigateToAlerts,
}) => {
  const [input, setInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [sendReplyToWa, setSendReplyToWa] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sendingMsgId, setSendingMsgId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const effectivePhone = normalizePhoneInput(
    whatsappPhone || backendHealth?.defaultWhatsAppPhone || '+256772946768'
  );

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length]);

  const copyText = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handleSubmit = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || chatBusy) return;
    setChatBusy(true);
    setFeedback(null);
    setInput('');
    try {
      await onSendChatMessage(trimmed, sendReplyToWa);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to process chat message.');
    } finally {
      setChatBusy(false);
    }
  };

  const batchSummaryText =
    insights.length > 0
      ? formatBatchSummariesForWhatsApp(
          insights.slice(0, 8).map((i) => ({
            senderName: i.senderName,
            subject: i.subject,
            priority: i.priority,
            summary: i.summary,
            actionRequired: i.actionRequired,
            deadline: i.deadline || null,
          }))
        )
      : formatBatchSummariesForWhatsApp(
          emails.slice(0, 5).map((e) => ({
            senderName: e.senderName,
            subject: e.subject,
            priority: 'normal',
            summary: e.snippet,
          }))
        );

  const handleBatchApiSend = async () => {
    if (!batchSummaryText) return;
    setSendingMsgId('batch');
    setFeedback(null);
    try {
      const res = await onSendDirectToWhatsApp(
        batchSummaryText,
        `Batch Inbox Summary (${Math.min(insights.length || emails.length, 8)} emails)`,
        'batch_summary'
      );
      setFeedback(
        res.status === 'sent'
          ? `Sent ${Math.min(insights.length || emails.length, 8)} summaries to ${effectivePhone}.`
          : res.error || 'Self-Chat link is ready if automatic WhatsApp API is not configured.'
      );
    } finally {
      setSendingMsgId(null);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Main WhatsApp-Style MailBridge Chat Thread */}
      <section className="lg:col-span-8 flex flex-col rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden min-h-[620px] max-h-[82vh]">
        {/* Chat Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <MessageSquare className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-bold text-slate-900 dark:text-white truncate">
                MailBridge Chat &amp; WhatsApp Inbox
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Target: <span className="font-mono font-medium">{effectivePhone}</span> ·{' '}
                {hasAutoDeliveryApi ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                    Auto-Send Active
                  </span>
                ) : (
                  <span className="text-amber-600 dark:text-amber-400 font-medium">
                    Self-Chat Mode (1-click wa.me)
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onPushSummariesToChat}
              disabled={analyzingBatch || emails.length === 0}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {analyzingBatch ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-[#174EA6] dark:text-[#00BCD4]" />
              )}
              {analyzingBatch ? 'Summarizing...' : 'Sync Summaries'}
            </button>

            {batchSummaryText && (
              <a
                href={buildWhatsAppDeepLink(effectivePhone, batchSummaryText)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Text Myself All
              </a>
            )}

            {messages.length > 0 && (
              <button
                type="button"
                onClick={onClearChat}
                title="Clear chat history"
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Chat Scroll Stream */}
        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto bg-[#EFEAE2] p-4 sm:p-5 space-y-3 dark:bg-slate-950"
        >
          {messages.length === 0 ? (
            <div className="mx-auto max-w-md rounded-2xl bg-white p-5 text-center shadow-xs dark:bg-slate-900">
              <Bot className="mx-auto h-8 w-8 text-emerald-600 dark:text-emerald-400" />
              <h2 className="mt-2.5 text-sm font-bold text-slate-900 dark:text-white">
                Your Email-to-WhatsApp Bridge is Ready
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Ask Gemini about your inbox below, click <strong>Sync Summaries</strong> to stream
                every analyzed email here, or click <strong>Text Myself All</strong> to open your
                WhatsApp self-chat (<span className="font-mono">{effectivePhone}</span>) with your
                summaries pre-filled.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const shareText = msg.whatsappText || msg.text;
              const linkedEmail = msg.messageId
                ? emails.find((e) => e.messageId === msg.messageId)
                : undefined;

              return (
                <div
                  key={msg.id}
                  className={`flex ${msg.direction === 'inbound' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[92%] sm:max-w-[82%] rounded-2xl p-3.5 text-xs shadow-xs ${
                      msg.direction === 'inbound'
                        ? 'bg-[#D9FDD3] text-slate-900 dark:bg-emerald-900/60 dark:text-slate-100'
                        : 'bg-white text-slate-800 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-semibold text-[11px] text-emerald-800 dark:text-emerald-400 truncate">
                          {msg.title}
                        </span>
                        {msg.priority && <PriorityIndicator priority={msg.priority} />}
                      </div>
                      <span className="font-mono text-[10px] text-slate-400 shrink-0 tabular-nums">
                        {new Date(msg.timestampIso).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    <pre className="mt-2 whitespace-pre-wrap font-sans text-xs leading-relaxed">
                      {msg.text}
                    </pre>

                    {msg.whatsappText && msg.whatsappText !== msg.text && (
                      <div className="mt-2.5 rounded-xl border border-emerald-200/70 bg-emerald-50/50 p-2.5 dark:border-emerald-900/40 dark:bg-slate-950/60">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                          WhatsApp Ready Format
                        </p>
                        <pre className="mt-1 whitespace-pre-wrap font-mono text-[11px] leading-relaxed">
                          {msg.whatsappText}
                        </pre>
                      </div>
                    )}

                    {msg.direction === 'outbound' && (
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                        <span className="text-[10px] uppercase tracking-wide text-slate-400">
                          {msg.status}
                        </span>

                        <div className="flex flex-wrap items-center gap-2.5">
                          {linkedEmail && (
                            <button
                              type="button"
                              onClick={() => onOpenEmail(linkedEmail.messageId)}
                              className="text-[11px] font-medium text-[#174EA6] hover:underline dark:text-[#00BCD4]"
                            >
                              Open Email
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => copyText(msg.id, shareText)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                          >
                            {copiedId === msg.id ? (
                              <Check className="h-3 w-3 text-emerald-600" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            {copiedId === msg.id ? 'Copied' : 'Copy'}
                          </button>

                          {hasAutoDeliveryApi && (
                            <button
                              type="button"
                              disabled={sendingMsgId === msg.id}
                              onClick={async () => {
                                setSendingMsgId(msg.id);
                                setFeedback(null);
                                try {
                                  const res = await onSendDirectToWhatsApp(
                                    shareText,
                                    msg.title,
                                    msg.messageId
                                  );
                                  setFeedback(
                                    res.status === 'sent'
                                      ? `Delivered to ${effectivePhone}.`
                                      : res.error || 'Unable to deliver automatically.'
                                  );
                                } finally {
                                  setSendingMsgId(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#174EA6] hover:underline disabled:opacity-50 dark:text-[#00BCD4]"
                            >
                              <Send className="h-3 w-3" />
                              {sendingMsgId === msg.id ? 'Sending...' : 'Auto-Send'}
                            </button>
                          )}

                          <a
                            href={buildWhatsAppDeepLink(effectivePhone, shareText)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                          >
                            Text Myself
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Chat Composer */}
        <div className="border-t border-slate-100 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900 space-y-2.5">
          {feedback && (
            <p className="text-xs font-medium text-[#174EA6] dark:text-[#00BCD4] px-1">
              {feedback}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={chatBusy}
                onClick={() => handleSubmit(prompt)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {prompt}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSubmit(input);
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask Gemini about your emails, request a WhatsApp summary, or type DIGEST / DRAFT / HELP..."
              className="flex-1 min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 outline-none focus:border-[#174EA6] focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <div className="flex items-center gap-2">
              {hasAutoDeliveryApi && (
                <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 min-h-[44px] text-xs text-slate-700 cursor-pointer dark:border-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={sendReplyToWa}
                    onChange={(e) => setSendReplyToWa(e.target.checked)}
                    className="h-3.5 w-3.5 accent-emerald-600"
                  />
                  <span>Also WA</span>
                </label>
              )}
              <button
                type="submit"
                disabled={chatBusy || !input.trim()}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#174EA6] px-5 text-sm font-semibold text-white hover:bg-[#133f87] disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                {chatBusy ? 'Thinking...' : 'Send'}
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Right Rail: Quick Self-Chat & Email Summary Queue */}
      <div className="lg:col-span-4 space-y-5">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-3">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              WhatsApp Inbox Delivery
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <strong>Self-Chat ({effectivePhone}):</strong> Click any <em>Text Myself</em> button to
            open your personal WhatsApp chat with yourself and send the summary straight into your
            WhatsApp inbox.
          </p>

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              disabled={generatingDigest || emails.length === 0}
              onClick={async () => {
                setFeedback(null);
                try {
                  const res = await onSendDailyDigest();
                  setFeedback(
                    res.status === 'sent'
                      ? `Daily Gemini digest sent to ${effectivePhone}.`
                      : res.error || 'Daily Gemini digest posted in MailBridge Chat.'
                  );
                } catch (err) {
                  setFeedback(err instanceof Error ? err.message : 'Digest generation failed.');
                }
              }}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <MessageSquare className="h-4 w-4" />
              {generatingDigest ? 'Generating Digest...' : 'Generate & Post Daily Digest'}
            </button>

            {hasAutoDeliveryApi && batchSummaryText && (
              <button
                type="button"
                disabled={sendingMsgId === 'batch'}
                onClick={handleBatchApiSend}
                className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Send className="h-3.5 w-3.5" />
                {sendingMsgId === 'batch' ? 'Sending...' : 'Auto-Send All Summaries via API'}
              </button>
            )}

            <button
              type="button"
              onClick={onNavigateToAlerts}
              className="w-full min-h-[38px] rounded-xl border border-slate-200 px-4 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Configure Auto-Send (CallMeBot / Meta)
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white border-b border-slate-100 pb-3 dark:border-slate-800">
            Ready Summaries ({insights.length})
          </h2>
          {insights.length === 0 ? (
            <p className="py-5 text-xs text-slate-500 dark:text-slate-400">
              No analyzed emails yet. Click <strong>Sync Summaries</strong> above or analyze emails
              in your Inbox.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[360px] overflow-y-auto">
              {insights.slice(0, 10).map((item) => {
                const waBody = formatEmailForWhatsApp({
                  priority: item.priority,
                  senderName: item.senderName,
                  subject: item.subject,
                  summary: item.summary,
                  actionRequired: item.actionRequired,
                  deadline: item.deadline,
                });
                return (
                  <div key={item.messageId} className="py-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <PriorityIndicator priority={item.priority} />
                      <a
                        href={buildWhatsAppDeepLink(effectivePhone, waBody)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                      >
                        Text Myself
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenEmail(item.messageId)}
                      className="text-left block w-full hover:opacity-80"
                    >
                      <p className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-1">
                        {item.subject}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                        {item.summary}
                      </p>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
