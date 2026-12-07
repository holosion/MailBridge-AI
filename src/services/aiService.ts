import type {
  AutoSendScope,
  BackendHealth,
  DeadlineConfidence,
  EmailMessage,
  EmailPriority,
  SensitivityMode,
  SuggestedReplyDraft,
  UserPreferences,
  WhatsAppPreviewMessage,
  WhatsAppWebhookEvent,
} from '../types/mailbridge';

export interface AnalyzedEmailResponse {
  priority: EmailPriority;
  summary: string;
  reason: string;
  action_required: string;
  deadline: string | null;
  deadline_confidence: DeadlineConfidence;
  suggested_action: string;
  whatsapp_summary?: string;
  suggested_replies?: SuggestedReplyDraft[];
}

export function formatEmailForWhatsApp(input: {
  priority?: EmailPriority | string;
  senderName: string;
  subject: string;
  summary: string;
  actionRequired?: string;
  deadline?: string | null;
}): string {
  const lines = [
    `*MailBridge AI · ${(input.priority || 'important').toUpperCase()}*`,
    `*From:* ${input.senderName || 'Unknown Sender'}`,
    `*Subject:* ${input.subject || '(No subject)'}`,
    `*Summary:* ${input.summary}`,
    `*Action:* ${input.actionRequired || 'Review email.'}`,
  ];
  if (input.deadline && input.deadline.trim() && input.deadline.trim().toLowerCase() !== 'null') {
    lines.push(`*Deadline:* ${input.deadline.trim()}`);
  }
  return lines.join('\n');
}

export function normalizePhoneInput(raw: string): string {
  const cleaned = raw.replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  return cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
}

export function buildWhatsAppDeepLink(phoneNumber: string, text: string): string {
  const digits = normalizePhoneInput(phoneNumber).replace(/[^\d]/g, '');
  const encoded = encodeURIComponent(text);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function formatBatchSummariesForWhatsApp(
  items: Array<{
    senderName: string;
    subject: string;
    priority?: EmailPriority | string;
    summary: string;
    actionRequired?: string;
    deadline?: string | null;
  }>
): string {
  if (items.length === 0) return '';
  const header = `*MailBridge AI · ${items.length} Email ${items.length === 1 ? 'Summary' : 'Summaries'}*\n`;
  const blocks = items.slice(0, 8).map((item, idx) => {
    const parts = [
      `${idx + 1}. *[${(item.priority || 'normal').toUpperCase()}]* ${item.senderName} — _${item.subject}_`,
      `   • ${item.summary}`,
    ];
    if (item.actionRequired && !/no (immediate )?action/i.test(item.actionRequired)) {
      parts.push(`   • *Action:* ${item.actionRequired}`);
    }
    if (item.deadline && item.deadline.trim() && item.deadline.trim().toLowerCase() !== 'null') {
      parts.push(`   • *Deadline:* ${item.deadline.trim()}`);
    }
    return parts.join('\n');
  });
  return `${header}\n${blocks.join('\n\n')}`.slice(0, 1800);
}

const storageKey = (prefix: string, uid: string) => `mailbridge_${prefix}_${uid || 'demo_user'}`;

export function getStoredCallMeBotKey(uid: string): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(storageKey('callmebot', uid)) || '';
  } catch {
    return '';
  }
}

export function saveStoredCallMeBotKey(uid: string, apiKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = apiKey.trim();
    if (clean) {
      window.localStorage.setItem(storageKey('callmebot', uid), clean);
    } else {
      window.localStorage.removeItem(storageKey('callmebot', uid));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function getStoredAutoSendScope(uid: string): AutoSendScope {
  if (typeof window === 'undefined') return 'all';
  try {
    const val = window.localStorage.getItem(storageKey('autosend', uid));
    return val === 'urgent_only' ? 'urgent_only' : 'all';
  } catch {
    return 'all';
  }
}

export function saveStoredAutoSendScope(uid: string, scope: AutoSendScope): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey('autosend', uid), scope);
  } catch {
    // Ignore storage quota errors
  }
}

export function getStoredChatMessages(uid: string): WhatsAppPreviewMessage[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(storageKey('chat', uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-50) : [];
  } catch {
    return [];
  }
}

export function saveStoredChatMessages(uid: string, messages: WhatsAppPreviewMessage[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey('chat', uid), JSON.stringify(messages.slice(-50)));
  } catch {
    // Ignore storage quota errors
  }
}

export function downloadMailBridgeVCard(phoneNumber: string): void {
  if (typeof window === 'undefined') return;
  const clean = normalizePhoneInput(phoneNumber);
  const vcard = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    'FN:MailBridge AI',
    'ORG:MailBridge AI Email Assistant',
    clean ? `TEL;TYPE=CELL:${clean}` : '',
    'NOTE:MailBridge AI Gmail-to-WhatsApp summary chat',
    'END:VCARD',
  ]
    .filter(Boolean)
    .join('\r\n');
  const blob = new Blob([vcard], { type: 'text/vcard;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'MailBridge-AI.vcf';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function fetchBackendHealth(): Promise<BackendHealth> {
  const res = await fetch('/api/health');
  if (!res.ok) {
    throw new Error('Unable to reach MailBridge AI backend.');
  }
  return (await res.json()) as BackendHealth;
}

export async function analyzeEmailWithGemini(
  email: EmailMessage,
  preferences?: Pick<UserPreferences, 'focusCategories' | 'prioritySenders' | 'sensitivity'>
): Promise<AnalyzedEmailResponse> {
  const res = await fetch('/api/ai/analyze-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messageId: email.messageId,
      senderName: email.senderName,
      senderEmail: email.senderEmail,
      subject: email.subject,
      bodyText: email.bodyText,
      receivedAt: email.receivedAt,
      userPreferences: {
        focusCategories: preferences?.focusCategories ?? [],
        prioritySenders: preferences?.prioritySenders ?? [],
        sensitivity: (preferences?.sensitivity ?? 'balanced') as SensitivityMode,
      },
    }),
  });

  const data = (await res.json()) as { analysis?: AnalyzedEmailResponse; error?: string };
  if (!res.ok || !data.analysis) {
    throw new Error(data.error || 'Gemini email analysis failed.');
  }
  return data.analysis;
}

export async function verifyWhatsAppRecipient(
  phoneNumber: string,
  callmebotApiKey?: string
): Promise<{
  configured: boolean;
  provider?: 'meta_cloud' | 'callmebot';
  status: 'verified' | 'unconfigured' | 'failed';
  error?: string;
}> {
  const res = await fetch('/api/notifications/whatsapp/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      phoneNumber: normalizePhoneInput(phoneNumber),
      callmebotApiKey: callmebotApiKey?.trim() || undefined,
    }),
  });
  const data = await res.json();
  return {
    configured: Boolean(data.configured),
    provider: data.provider,
    status: data.status || (res.ok ? 'verified' : 'failed'),
    error: data.error,
  };
}

export async function sendWhatsAppUrgentAlert(payload: {
  phoneNumber: string;
  senderName: string;
  subject: string;
  summary: string;
  actionRequired: string;
  priority: EmailPriority | string;
  deadline?: string | null;
  whatsappSummary?: string;
  callmebotApiKey?: string;
}): Promise<{
  configured: boolean;
  provider?: 'meta_cloud' | 'callmebot';
  status: 'sent' | 'unconfigured' | 'failed';
  formattedMessage?: string;
  providerMessageId?: string | null;
  error?: string;
}> {
  const res = await fetch('/api/notifications/whatsapp/send-alert', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      phoneNumber: normalizePhoneInput(payload.phoneNumber),
      callmebotApiKey: payload.callmebotApiKey?.trim() || undefined,
    }),
  });
  const data = await res.json();
  return {
    configured: Boolean(data.configured),
    provider: data.provider,
    status: data.status || (res.ok ? 'sent' : 'failed'),
    formattedMessage: data.formattedMessage,
    providerMessageId: data.providerMessageId ?? null,
    error: data.error,
  };
}

export async function generateAndSendDailyDigest(payload: {
  emails: Array<{
    messageId: string;
    senderName: string;
    subject: string;
    priority?: string;
    summary?: string;
    actionRequired?: string;
    deadline?: string | null;
    snippet?: string;
  }>;
  phoneNumber?: string;
  sendToWhatsApp?: boolean;
  callmebotApiKey?: string;
}): Promise<{
  digest: { headline: string; whatsappDigest: string };
  whatsapp: {
    configured: boolean;
    provider?: 'meta_cloud' | 'callmebot';
    status: 'sent' | 'unconfigured' | 'failed';
    formattedMessage?: string;
    error?: string;
  } | null;
}> {
  const res = await fetch('/api/ai/daily-digest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      phoneNumber: payload.phoneNumber ? normalizePhoneInput(payload.phoneNumber) : undefined,
      callmebotApiKey: payload.callmebotApiKey?.trim() || undefined,
    }),
  });
  const data = await res.json();
  if (!data.digest) {
    throw new Error(data.error || 'Failed to generate daily WhatsApp digest.');
  }
  return {
    digest: data.digest,
    whatsapp: data.whatsapp ?? null,
  };
}

export async function fetchWhatsAppWebhookEvents(): Promise<WhatsAppWebhookEvent[]> {
  const res = await fetch('/api/notifications/whatsapp/events');
  if (!res.ok) return [];
  const data = (await res.json()) as { events?: WhatsAppWebhookEvent[] };
  return Array.isArray(data.events) ? data.events : [];
}

export async function chatWithMailBridge(payload: {
  message: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  emails: Array<{
    messageId: string;
    senderName: string;
    senderEmail?: string;
    subject: string;
    snippet?: string;
    priority?: string;
    summary?: string;
    actionRequired?: string;
    deadline?: string | null;
    isUnread?: boolean;
  }>;
  phoneNumber?: string;
  sendToWhatsApp?: boolean;
  callmebotApiKey?: string;
}): Promise<{
  reply: string;
  whatsappText: string | null;
  wantsWhatsAppSend: boolean;
  referencedMessageIds: string[];
  whatsapp: {
    configured: boolean;
    provider?: 'meta_cloud' | 'callmebot';
    status: 'sent' | 'verified' | 'unconfigured' | 'failed';
    formattedMessage: string;
    error?: string;
  } | null;
}> {
  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      phoneNumber: payload.phoneNumber ? normalizePhoneInput(payload.phoneNumber) : undefined,
      callmebotApiKey: payload.callmebotApiKey?.trim() || undefined,
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.reply) {
    throw new Error(data.error || 'MailBridge AI chat request failed.');
  }
  return {
    reply: data.reply,
    whatsappText: data.whatsappText ?? null,
    wantsWhatsAppSend: Boolean(data.wantsWhatsAppSend),
    referencedMessageIds: Array.isArray(data.referencedMessageIds) ? data.referencedMessageIds : [],
    whatsapp: data.whatsapp ?? null,
  };
}

export function isWithinQuietHours(prefs: Pick<UserPreferences, 'quietHoursEnabled' | 'quietHoursStart' | 'quietHoursEnd'>): boolean {
  if (!prefs.quietHoursEnabled) return false;
  const now = new Date();
  const currentMins = now.getHours() * 60 + now.getMinutes();

  const [sh, sm] = prefs.quietHoursStart.split(':').map(Number);
  const [eh, em] = prefs.quietHoursEnd.split(':').map(Number);
  const startMins = sh * 60 + sm;
  const endMins = eh * 60 + em;

  if (startMins <= endMins) {
    return currentMins >= startMins && currentMins < endMins;
  }
  // Overnight quiet hours e.g. 22:00 to 07:00
  return currentMins >= startMins || currentMins < endMins;
}

export async function triggerBrowserUrgentNotification(
  title: string,
  body: string
): Promise<'sent' | 'failed'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'failed';
  }
  try {
    if (Notification.permission === 'default') {
      await Notification.requestPermission();
    }
    if (Notification.permission === 'granted') {
      new Notification(title, { body });
      return 'sent';
    }
    return 'failed';
  } catch {
    return 'failed';
  }
}
