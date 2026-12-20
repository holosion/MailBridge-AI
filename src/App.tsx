import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Home,
  Inbox,
  MessageSquare,
  Moon,
  RefreshCw,
  Settings,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { AiInsightsView } from './components/AiInsightsView';
import { AlertsView } from './components/AlertsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomeDashboard } from './components/HomeDashboard';
import { MailBridgeChatView } from './components/MailBridgeChatView';
import { MailBridgeLogo } from './components/MailBridgeLogo';
import { OnboardingFlow } from './components/OnboardingFlow';
import { SettingsView } from './components/SettingsView';
import { SmartInboxView } from './components/SmartInboxView';
import { SAMPLE_DEMO_EMAILS } from './data/demoEmails';
import {
  authorizeGmailReadOnly,
  clearGmailAccessToken,
  getGmailAccessToken,
  signInWithGoogleIdentity,
  signOutAccount,
  subscribeToAuthChanges,
  testFirestoreConnection,
} from './lib/firebase';
import {
  analyzeEmailWithGemini,
  chatWithMailBridge,
  fetchBackendHealth,
  formatEmailForWhatsApp,
  generateAndSendDailyDigest,
  getStoredAutoSendScope,
  getStoredCallMeBotKey,
  getStoredChatMessages,
  getStoredN8nConfig,
  isWithinQuietHours,
  saveStoredAutoSendScope,
  saveStoredCallMeBotKey,
  saveStoredChatMessages,
  saveStoredN8nConfig,
  sendToN8nWebhook,
  sendWhatsAppUrgentAlert,
  triggerBrowserUrgentNotification,
  verifyWhatsAppRecipient,
} from './services/aiService';
import {
  createDeadlineReminder,
  deleteAllUserStoredData,
  ensureUserPreferences,
  ensureUserProfile,
  ensureWhatsAppConfig,
  recordAlertLog,
  saveUserPreferences,
  saveWhatsAppConfig,
  subscribeUserAlerts,
  subscribeUserInsights,
  subscribeUserReminders,
  toggleActionCompleted,
  toggleReminderCompleted,
  updateUserProfileFields,
  upsertEmailInsight,
} from './services/firestoreService';
import { fetchRecentGmailMessages, GmailAuthError } from './services/gmailService';
import type {
  AlertLog,
  AutoSendScope,
  BackendHealth,
  DeadlineReminder,
  EmailAnalysisExtras,
  EmailInsightRecord,
  EmailMessage,
  EmailPriority,
  N8nWebhookConfig,
  NavTab,
  SensitivityMode,
  UserPreferences,
  UserProfile,
  WhatsAppConfig,
  WhatsAppPreviewMessage,
} from './types/mailbridge';

function MailBridgeShell() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [gmailToken, setGmailToken] = useState<string | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [whatsappConfig, setWhatsappConfig] = useState<WhatsAppConfig | null>(null);
  const [backendHealth, setBackendHealth] = useState<BackendHealth | null>(null);

  const [emails, setEmails] = useState<EmailMessage[]>([]);
  const [insights, setInsights] = useState<EmailInsightRecord[]>([]);
  const [reminders, setReminders] = useState<DeadlineReminder[]>([]);
  const [alerts, setAlerts] = useState<AlertLog[]>([]);

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [loadingEmails, setLoadingEmails] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [analyzingMessageId, setAnalyzingMessageId] = useState<string | null>(null);
  const [analyzingBatch, setAnalyzingBatch] = useState(false);
  const [sendingWhatsAppId, setSendingWhatsAppId] = useState<string | null>(null);
  const [generatingDigest, setGeneratingDigest] = useState(false);
  const [analysisExtrasMap, setAnalysisExtrasMap] = useState<Record<string, EmailAnalysisExtras>>({});
  const [whatsappPreviewMessages, setWhatsappPreviewMessages] = useState<WhatsAppPreviewMessage[]>(() =>
    getStoredChatMessages('demo_user')
  );
  const [callmebotApiKey, setCallmebotApiKey] = useState<string>(() =>
    getStoredCallMeBotKey('demo_user')
  );
  const [autoSendScope, setAutoSendScope] = useState<AutoSendScope>(() =>
    getStoredAutoSendScope('demo_user')
  );
  const [n8nConfig, setN8nConfig] = useState<N8nWebhookConfig>(() =>
    getStoredN8nConfig('demo_user')
  );
  const [darkMode, setDarkMode] = useState(false);

  const activeStorageUid = authUser && !isDemoMode ? authUser.uid : 'demo_user';
  const defaultWhatsAppPhone = backendHealth?.defaultWhatsAppPhone || '+256772946768';
  const effectiveWhatsAppPhone = whatsappConfig?.phoneNumber?.trim() || defaultWhatsAppPhone;
  const hasDirectWhatsAppApi = Boolean(
    backendHealth?.whatsappConfigured ||
      backendHealth?.callmebotConfigured ||
      callmebotApiKey.trim()
  );
  const hasN8nDelivery = Boolean(n8nConfig.enabled && n8nConfig.webhookUrl.trim());
  const hasAutoDeliveryApi = hasDirectWhatsAppApi || hasN8nDelivery;

  // Track messageIds already alerted in current session to prevent duplicate dispatches
  const alertedMessageIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    setCallmebotApiKey(getStoredCallMeBotKey(activeStorageUid));
    setAutoSendScope(getStoredAutoSendScope(activeStorageUid));
    setN8nConfig(getStoredN8nConfig(activeStorageUid));
    setWhatsappPreviewMessages(getStoredChatMessages(activeStorageUid));
  }, [activeStorageUid]);

  useEffect(() => {
    saveStoredChatMessages(activeStorageUid, whatsappPreviewMessages);
  }, [activeStorageUid, whatsappPreviewMessages]);

  useEffect(() => {
    testFirestoreConnection();
    fetchBackendHealth()
      .then(setBackendHealth)
      .catch(() => setBackendHealth(null));
  }, []);

  useEffect(() => {
    const unsub = subscribeToAuthChanges(async (user, token) => {
      setAuthUser(user);
      setGmailToken(token);
      try {
        if (user) {
          setIsDemoMode(false);
          const [prof, prefs, wa] = await Promise.all([
            ensureUserProfile(user.uid, user.email || '', user.displayName || 'MailBridge User'),
            ensureUserPreferences(user.uid),
            ensureWhatsAppConfig(user.uid),
          ]);
          setProfile(prof);
          setPreferences({
            ...prefs,
            whatsappAlertsEnabled: prefs.whatsappAlertsEnabled || Boolean(wa.phoneNumber),
          });
          setWhatsappConfig(
            wa.phoneNumber
              ? wa
              : {
                  ...wa,
                  phoneNumber: defaultWhatsAppPhone,
                  optInGranted: true,
                }
          );
          setDarkMode(Boolean(prof.darkMode));
        } else {
          setProfile(null);
          setPreferences(null);
          setWhatsappConfig(null);
          setInsights([]);
          setReminders([]);
          setAlerts([]);
          setEmails([]);
        }
      } catch (err) {
        console.error('Auth initialization error:', err);
        setEmailError(
          err instanceof Error
            ? err.message
            : 'Failed to load your Firestore profile. Make sure Firestore Database is enabled.'
        );
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  // Attach Firestore real-time listeners only when authenticated
  useEffect(() => {
    if (!authUser) return;
    const unsubInsights = subscribeUserInsights(authUser.uid, (rows) => {
      setInsights(rows);
    });
    const unsubReminders = subscribeUserReminders(authUser.uid, (rows) => {
      setReminders(rows);
    });
    const unsubAlerts = subscribeUserAlerts(authUser.uid, (rows) => {
      setAlerts(rows);
      for (const a of rows) {
        alertedMessageIdsRef.current.add(a.messageId);
      }
    });
    return () => {
      unsubInsights();
      unsubReminders();
      unsubAlerts();
    };
  }, [authUser]);

  const insightsMap = useMemo(() => {
    const map: Record<string, EmailInsightRecord> = {};
    for (const item of insights) {
      map[item.messageId] = item;
    }
    return map;
  }, [insights]);

  const refreshGmailInbox = useCallback(async (tokenOverride?: string | null) => {
    if (isDemoMode) {
      setEmails(SAMPLE_DEMO_EMAILS);
      setEmailError(null);
      return;
    }
    const token = tokenOverride ?? getGmailAccessToken();
    if (!token) {
      return;
    }
    setLoadingEmails(true);
    setEmailError(null);
    try {
      const fetched = await fetchRecentGmailMessages(token, 20);
      setEmails(fetched);
    } catch (err) {
      if (err instanceof GmailAuthError) {
        clearGmailAccessToken();
        setGmailToken(null);
      }
      setEmailError(err instanceof Error ? err.message : 'Unable to retrieve Gmail inbox.');
    } finally {
      setLoadingEmails(false);
    }
  }, [isDemoMode]);

  useEffect(() => {
    if (isDemoMode) {
      setEmails(SAMPLE_DEMO_EMAILS);
      return;
    }
    if (gmailToken) {
      refreshGmailInbox(gmailToken);
    }
  }, [isDemoMode, gmailToken, refreshGmailInbox]);

  const handleGoogleSignIn = async () => {
    const user = await signInWithGoogleIdentity();
    setAuthUser(user);
  };

  const handleConnectGmail = async () => {
    const { user, accessToken } = await authorizeGmailReadOnly();
    setAuthUser(user);
    setGmailToken(accessToken);
    setIsDemoMode(false);
    await updateUserProfileFields(user.uid, { gmailConnected: true });
    setProfile((prev) => (prev ? { ...prev, gmailConnected: true } : prev));
    await refreshGmailInbox(accessToken);
  };

  const handleEnterDemoMode = () => {
    setIsDemoMode(true);
    setEmails(SAMPLE_DEMO_EMAILS);
    setProfile({
      uid: 'demo_user',
      email: 'demo@mailbridge.example',
      displayName: 'Demo Preview',
      onboardingCompleted: true,
      gmailConnected: false,
      aiConsentGranted: true,
      darkMode,
    });
    setPreferences({
      uid: 'demo_user',
      focusCategories: ['university', 'jobs', 'work', 'security'],
      prioritySenders: ['exams@university.edu'],
      sensitivity: 'balanced',
      quietHoursEnabled: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
      pushAlertsEnabled: true,
      whatsappAlertsEnabled: true,
    });
    setWhatsappConfig({
      uid: 'demo_user',
      phoneNumber: defaultWhatsAppPhone,
      verified: false,
      verificationStatus: 'pending_verification',
      optInGranted: true,
      lastTestStatus: 'Ready for Self-Chat (+256772946768)',
    });
  };

  const persistAlertEntry = async (logEntry: Omit<AlertLog, 'id' | 'uid' | 'createdAt'>) => {
    if (authUser && !isDemoMode) {
      await recordAlertLog(authUser.uid, logEntry);
    } else {
      setAlerts((prev) => [
        { ...logEntry, uid: 'demo_user', createdAtIso: new Date().toISOString() },
        ...prev,
      ]);
    }
  };

  const appendWhatsAppPreview = (entry: Omit<WhatsAppPreviewMessage, 'id' | 'timestampIso'>) => {
    setWhatsappPreviewMessages((prev) => [
      ...prev.slice(-49),
      {
        ...entry,
        id: `wa_msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        timestampIso: new Date().toISOString(),
      },
    ]);
  };

  const dispatchEmailNotifications = async (
    email: EmailMessage,
    summary: string,
    actionRequired: string,
    priority: EmailPriority,
    deadline?: string | null,
    whatsappSummary?: string
  ) => {
    const formattedText =
      whatsappSummary ||
      formatEmailForWhatsApp({
        priority,
        senderName: email.senderName,
        subject: email.subject,
        summary,
        actionRequired,
        deadline,
      });

    // Always stream analyzed summaries into MailBridge Chat (deduped per messageId)
    setWhatsappPreviewMessages((prev) => {
      const nextEntry: WhatsAppPreviewMessage = {
        id: `wa_msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        direction: 'outbound',
        title: `${email.senderName}: ${email.subject}`,
        text: formattedText,
        whatsappText: formattedText,
        status: hasAutoDeliveryApi ? 'queued' : 'self-chat ready',
        timestampIso: new Date().toISOString(),
        messageId: email.messageId,
        priority,
      };
      const filtered = prev.filter((m) => m.messageId !== email.messageId);
      return [...filtered.slice(-49), nextEntry];
    });

    const isUrgent = priority === 'urgent';
    const shouldAutoWhatsApp =
      Boolean(preferences?.whatsappAlertsEnabled) &&
      Boolean(whatsappConfig?.optInGranted) &&
      (isUrgent || autoSendScope === 'all');

    if (alertedMessageIdsRef.current.has(email.messageId)) return;
    if (isUrgent || shouldAutoWhatsApp) {
      alertedMessageIdsRef.current.add(email.messageId);
    }

    const quiet = preferences ? isWithinQuietHours(preferences) : false;

    // 1. Mobile / Web Push Notification (urgent only)
    if (isUrgent && preferences?.pushAlertsEnabled) {
      const pushStatus = quiet
        ? 'skipped_quiet_hours'
        : await triggerBrowserUrgentNotification(
            `URGENT: ${email.senderName}`,
            `${email.subject} — ${summary}`
          );

      await persistAlertEntry({
        messageId: email.messageId,
        channel: 'push',
        priority: 'urgent',
        title: `${email.senderName}: ${email.subject}`,
        body: summary,
        status: pushStatus,
        errorDetail:
          pushStatus === 'skipped_quiet_hours'
            ? 'Deferred due to quiet hours.'
            : pushStatus === 'failed'
              ? 'Browser notification permission not granted.'
              : '',
      });
    }

    // 2. Live WhatsApp API Delivery (when Meta Cloud or CallMeBot key is configured)
    if (shouldAutoWhatsApp && hasAutoDeliveryApi && effectiveWhatsAppPhone) {
      const alertPriority = priority === 'urgent' ? 'urgent' : 'important';
      if (quiet && !isUrgent) {
        await persistAlertEntry({
          messageId: email.messageId,
          channel: 'whatsapp',
          priority: alertPriority,
          title: `${email.senderName}: ${email.subject}`,
          body: formattedText,
          status: 'skipped_quiet_hours',
          errorDetail: 'Deferred during quiet hours.',
        });
        return;
      }

      if (quiet && isUrgent) {
        await persistAlertEntry({
          messageId: email.messageId,
          channel: 'whatsapp',
          priority: 'urgent',
          title: email.subject,
          body: formattedText,
          status: 'skipped_quiet_hours',
          errorDetail: 'Deferred during quiet hours.',
        });
        return;
      }

      let finalStatus: 'sent' | 'failed' | 'unconfigured' = 'unconfigured';
      let finalError = '';

      if (hasN8nDelivery) {
        const n8nRes = await sendToN8nWebhook(n8nConfig, {
          event: 'email_summary',
          messageId: email.messageId,
          senderName: email.senderName,
          senderEmail: email.senderEmail,
          subject: email.subject,
          priority,
          summary,
          actionRequired,
          deadline: deadline ?? null,
          whatsappText: formattedText,
          recipientPhone: effectiveWhatsAppPhone,
          receivedAt: email.receivedAt,
          sentAt: new Date().toISOString(),
        });
        finalStatus = n8nRes.status;
        finalError = n8nRes.error || '';
      }

      if (hasDirectWhatsAppApi) {
        const waRes = await sendWhatsAppUrgentAlert({
          phoneNumber: effectiveWhatsAppPhone,
          senderName: email.senderName,
          subject: email.subject,
          summary,
          actionRequired,
          priority,
          deadline,
          whatsappSummary: formattedText,
          callmebotApiKey,
        });
        if (!hasN8nDelivery || waRes.status === 'sent') {
          finalStatus = waRes.status;
          finalError = waRes.error || '';
        }
      }

      setWhatsappPreviewMessages((prev) =>
        prev.map((m) =>
          m.messageId === email.messageId ? { ...m, status: finalStatus } : m
        )
      );

      await persistAlertEntry({
        messageId: email.messageId,
        channel: 'whatsapp',
        priority: alertPriority,
        title: `${email.senderName}: ${email.subject}`,
        body: formattedText,
        status: finalStatus,
        errorDetail: finalError,
      });
    }
  };

  const handleAnalyzeSingleEmail = async (email: EmailMessage) => {
    setAnalyzingMessageId(email.messageId);
    setEmailError(null);
    try {
      const analysis = await analyzeEmailWithGemini(email, preferences ?? undefined);
      const whatsappSummary =
        analysis.whatsapp_summary ||
        formatEmailForWhatsApp({
          priority: analysis.priority,
          senderName: email.senderName,
          subject: email.subject,
          summary: analysis.summary,
          actionRequired: analysis.action_required,
          deadline: analysis.deadline,
        });

      setAnalysisExtrasMap((prev) => ({
        ...prev,
        [email.messageId]: {
          whatsappSummary,
          suggestedReplies: analysis.suggested_replies ?? [],
        },
      }));

      const record: EmailInsightRecord = {
        uid: authUser?.uid || 'demo_user',
        messageId: email.messageId,
        threadId: email.threadId,
        senderName: email.senderName,
        senderEmail: email.senderEmail,
        subject: email.subject,
        snippet: email.snippet,
        receivedAt: email.receivedAt,
        isUnread: email.isUnread,
        isDemo: email.isDemo,
        priority: analysis.priority,
        summary: analysis.summary,
        reason: analysis.reason,
        actionRequired: analysis.action_required,
        deadline: analysis.deadline ?? '',
        deadlineConfidence: analysis.deadline_confidence,
        suggestedAction: analysis.suggested_action,
        actionCompleted: insightsMap[email.messageId]?.actionCompleted ?? false,
        reminderCreated: insightsMap[email.messageId]?.reminderCreated ?? false,
      };

      if (authUser && !isDemoMode) {
        await upsertEmailInsight(authUser.uid, record);
      } else {
        setInsights((prev) => [
          record,
          ...prev.filter((item) => item.messageId !== record.messageId),
        ]);
      }

      await dispatchEmailNotifications(
        email,
        analysis.summary,
        analysis.action_required,
        analysis.priority,
        analysis.deadline,
        whatsappSummary
      );
    } catch (err) {
      setEmailError(err instanceof Error ? err.message : 'Gemini analysis failed.');
    } finally {
      setAnalyzingMessageId(null);
    }
  };

  const handleSendEmailSummaryToWhatsApp = async (
    email: EmailMessage,
    insight: EmailInsightRecord
  ): Promise<{
    formattedText: string;
    configured: boolean;
    status: 'sent' | 'unconfigured' | 'failed' | 'preview';
    error?: string;
  }> => {
    setSendingWhatsAppId(email.messageId);
    try {
      const formattedText =
        analysisExtrasMap[email.messageId]?.whatsappSummary ||
        formatEmailForWhatsApp({
          priority: insight.priority,
          senderName: email.senderName,
          subject: email.subject,
          summary: insight.summary,
          actionRequired: insight.actionRequired,
          deadline: insight.deadline,
        });

      const phone = effectiveWhatsAppPhone;
      let res: {
        configured: boolean;
        status: 'sent' | 'unconfigured' | 'failed';
        formattedMessage?: string;
        error?: string;
      } = {
        configured: false,
        status: 'unconfigured',
        formattedMessage: formattedText,
      };

      if (hasN8nDelivery) {
        const n8nRes = await sendToN8nWebhook(n8nConfig, {
          event: 'email_summary',
          messageId: email.messageId,
          senderName: email.senderName,
          senderEmail: email.senderEmail,
          subject: email.subject,
          priority: insight.priority,
          summary: insight.summary,
          actionRequired: insight.actionRequired,
          deadline: insight.deadline || null,
          whatsappText: formattedText,
          recipientPhone: phone,
          receivedAt: email.receivedAt,
          sentAt: new Date().toISOString(),
        });
        res = {
          configured: true,
          status: n8nRes.status,
          formattedMessage: formattedText,
          error: n8nRes.error,
        };
      }

      if (hasDirectWhatsAppApi) {
        const directRes = await sendWhatsAppUrgentAlert({
          phoneNumber: phone,
          senderName: email.senderName,
          subject: email.subject,
          summary: insight.summary,
          actionRequired: insight.actionRequired,
          priority: insight.priority,
          deadline: insight.deadline,
          whatsappSummary: formattedText,
          callmebotApiKey,
        });
        if (!hasN8nDelivery || directRes.status === 'sent') {
          res = directRes;
        }
      }

      appendWhatsAppPreview({
        direction: 'outbound',
        title: `${email.senderName}: ${email.subject}`,
        text: res.formattedMessage || formattedText,
        whatsappText: res.formattedMessage || formattedText,
        status: res.status === 'unconfigured' ? 'self-chat ready' : res.status,
        messageId: email.messageId,
        priority: insight.priority,
      });

      await persistAlertEntry({
        messageId: email.messageId,
        channel: 'whatsapp',
        priority: insight.priority === 'urgent' ? 'urgent' : 'important',
        title: `${email.senderName}: ${email.subject}`,
        body: formattedText.slice(0, 680),
        status: res.status,
        errorDetail: res.error || '',
      });

      return {
        formattedText: res.formattedMessage || formattedText,
        configured: res.configured,
        status: res.status,
        error: res.error,
      };
    } finally {
      setSendingWhatsAppId(null);
    }
  };

  const handleGenerateDailyDigest = async (sendLive = true) => {
    setGeneratingDigest(true);
    setEmailError(null);
    try {
      const sourceItems =
        insights.length > 0
          ? insights.map((i) => ({
              messageId: i.messageId,
              senderName: i.senderName,
              subject: i.subject,
              priority: i.priority,
              summary: i.summary,
              actionRequired: i.actionRequired,
              deadline: i.deadline || null,
            }))
          : emails.slice(0, 8).map((e) => ({
              messageId: e.messageId,
              senderName: e.senderName,
              subject: e.subject,
              priority: 'normal',
              snippet: e.snippet,
            }));

      if (sourceItems.length === 0) {
        throw new Error('No emails available to summarize into a WhatsApp digest.');
      }

      const phone = effectiveWhatsAppPhone;
      const result = await generateAndSendDailyDigest({
        emails: sourceItems,
        phoneNumber: phone,
        sendToWhatsApp: Boolean(sendLive && phone && hasDirectWhatsAppApi),
        callmebotApiKey,
      });

      let waStatus = result.whatsapp?.status ?? 'unconfigured';
      let waError = result.whatsapp?.error;

      if (sendLive && hasN8nDelivery) {
        const n8nRes = await sendToN8nWebhook(n8nConfig, {
          event: 'daily_digest',
          messageId: 'daily_digest',
          senderName: 'MailBridge AI Digest',
          subject: result.digest.headline,
          priority: 'important',
          summary: result.digest.headline,
          actionRequired: 'Review daily email digest.',
          deadline: null,
          whatsappText: result.digest.whatsappDigest,
          recipientPhone: phone,
          sentAt: new Date().toISOString(),
        });
        if (!hasDirectWhatsAppApi || n8nRes.status === 'sent') {
          waStatus = n8nRes.status;
          waError = n8nRes.error;
        }
      }

      const deliveredViaAny = Boolean(result.whatsapp || (sendLive && hasN8nDelivery));
      appendWhatsAppPreview({
        direction: 'outbound',
        title: result.digest.headline,
        text: result.digest.whatsappDigest,
        whatsappText: result.digest.whatsappDigest,
        status: deliveredViaAny ? waStatus : 'self-chat ready',
        messageId: 'daily_digest',
      });

      if (deliveredViaAny && phone) {
        await persistAlertEntry({
          messageId: 'daily_digest',
          channel: 'whatsapp',
          priority: 'important',
          title: result.digest.headline,
          body: result.digest.whatsappDigest.slice(0, 680),
          status: waStatus,
          errorDetail: waError || '',
        });
      }

      return {
        headline: result.digest.headline,
        whatsappDigest: result.digest.whatsappDigest,
        status: deliveredViaAny ? waStatus : ('preview' as const),
        error: waError,
      };
    } finally {
      setGeneratingDigest(false);
    }
  };

  const handleAnalyzeCustomEmail = async (input: {
    senderName: string;
    senderEmail: string;
    subject: string;
    bodyText: string;
  }) => {
    const customEmail: EmailMessage = {
      messageId: `custom_${Date.now()}`,
      threadId: `thr_custom_${Date.now()}`,
      senderName: input.senderName.trim() || 'Custom Sender',
      senderEmail: input.senderEmail.trim() || 'sender@example.com',
      subject: input.subject.trim() || 'Custom Email Test',
      snippet: input.bodyText.trim().slice(0, 180),
      bodyText: input.bodyText.trim(),
      receivedAt: new Date().toISOString(),
      isUnread: true,
      isDemo: true,
      labels: ['INBOX', 'UNREAD'],
    };
    setEmails((prev) => [customEmail, ...prev]);
    setSelectedMessageId(customEmail.messageId);
    await handleAnalyzeSingleEmail(customEmail);
    return customEmail.messageId;
  };

  const handleSimulateWhatsAppCommand = async (rawCommand: string) => {
    const text = rawCommand.trim();
    if (!text) return;

    appendWhatsAppPreview({
      direction: 'inbound',
      title: 'You (WhatsApp)',
      text,
      status: 'received',
    });

    const cmd = text.toUpperCase().split(/\s+/)[0];
    if (cmd === 'HELP') {
      appendWhatsAppPreview({
        direction: 'outbound',
        title: 'MailBridge AI Bot',
        text: 'Commands:\n• *DIGEST* — Generate & send Gemini inbox summary\n• *DRAFT* — Show suggested replies for latest urgent/important email\n• *STATUS* — Check inbox & alert status\n• *STOP* — Pause WhatsApp alerts',
        status: 'preview',
      });
      return;
    }

    if (cmd === 'DIGEST') {
      await handleGenerateDailyDigest(false);
      return;
    }

    if (cmd === 'DRAFT') {
      const target = insights.find((i) => i.priority === 'urgent') ?? insights[0];
      if (!target) {
        appendWhatsAppPreview({
          direction: 'outbound',
          title: 'MailBridge AI Bot',
          text: 'No analyzed emails yet. Analyze an email in Inbox first, then reply DRAFT.',
          status: 'preview',
        });
        return;
      }
      const replies = analysisExtrasMap[target.messageId]?.suggestedReplies ?? [];
      const replyLines =
        replies.length > 0
          ? replies.map((r, idx) => `*${idx + 1}. ${r.label}:*\n${r.body}`).join('\n\n')
          : `Suggested next step: ${target.suggestedAction}`;
      appendWhatsAppPreview({
        direction: 'outbound',
        title: `Reply Drafts · ${target.subject}`,
        text: `*Draft replies for:* ${target.subject}\n\n${replyLines}`,
        status: 'preview',
        messageId: target.messageId,
      });
      return;
    }

    if (cmd === 'STATUS') {
      const urgentCount = insights.filter((i) => i.priority === 'urgent').length;
      appendWhatsAppPreview({
        direction: 'outbound',
        title: 'MailBridge AI Status',
        text: `Monitoring ${emails.length} emails (${insights.length} analyzed, ${urgentCount} urgent). WhatsApp Cloud API: ${backendHealth?.whatsappConfigured ? 'Configured' : 'Preview Mode'}.`,
        status: 'preview',
      });
      return;
    }

    if (cmd === 'STOP') {
      if (whatsappConfig) {
        await handleSaveWhatsApp(whatsappConfig.phoneNumber, false);
      }
      appendWhatsAppPreview({
        direction: 'outbound',
        title: 'MailBridge AI Bot',
        text: 'WhatsApp alerts paused. Re-enable anytime in Alerts or Settings.',
        status: 'preview',
      });
      return;
    }

    appendWhatsAppPreview({
      direction: 'outbound',
      title: 'MailBridge AI Bot',
      text: 'Unknown command. Reply *HELP*, *DIGEST*, *DRAFT*, *STATUS*, or *STOP*.',
      status: 'preview',
    });
  };

  const handleSendChatMessage = async (rawText: string, sendToWhatsApp: boolean) => {
    const text = rawText.trim();
    if (!text) return;
    const upper = text.toUpperCase();
    if (['HELP', 'DIGEST', 'DRAFT', 'STATUS', 'STOP'].includes(upper)) {
      await handleSimulateWhatsAppCommand(upper);
      return;
    }

    appendWhatsAppPreview({
      direction: 'inbound',
      title: 'You',
      text,
      status: 'sent',
    });

    const inboxContext = emails.slice(0, 20).map((e) => {
      const ins = insightsMap[e.messageId];
      return {
        messageId: e.messageId,
        senderName: e.senderName,
        senderEmail: e.senderEmail,
        subject: e.subject,
        snippet: e.snippet,
        isUnread: e.isUnread,
        priority: ins?.priority,
        summary: ins?.summary,
        actionRequired: ins?.actionRequired,
        deadline: ins?.deadline || null,
      };
    });

    const recentHistory = whatsappPreviewMessages.slice(-8).map((m) => ({
      role: (m.direction === 'inbound' ? 'user' : 'assistant') as 'user' | 'assistant',
      text: m.text,
    }));

    const chatRes = await chatWithMailBridge({
      message: text,
      history: recentHistory,
      emails: inboxContext,
      phoneNumber: effectiveWhatsAppPhone,
      sendToWhatsApp: Boolean(sendToWhatsApp && hasAutoDeliveryApi),
      callmebotApiKey,
    });

    appendWhatsAppPreview({
      direction: 'outbound',
      title: 'MailBridge AI',
      text: chatRes.reply,
      whatsappText: chatRes.whatsappText || chatRes.reply,
      status: chatRes.whatsapp ? chatRes.whatsapp.status : 'self-chat ready',
      messageId: chatRes.referencedMessageIds[0],
    });

    if (chatRes.whatsapp) {
      await persistAlertEntry({
        messageId: chatRes.referencedMessageIds[0] || 'chat_dispatch',
        channel: 'whatsapp',
        priority: 'important',
        title: 'MailBridge Chat WhatsApp Dispatch',
        body: chatRes.whatsapp.formattedMessage.slice(0, 680),
        status: chatRes.whatsapp.status === 'verified' ? 'sent' : chatRes.whatsapp.status,
        errorDetail: chatRes.whatsapp.error || '',
      });
    }
  };

  const handleSendDirectToWhatsApp = async (
    text: string,
    title: string,
    messageId?: string
  ) => {
    const res = await sendWhatsAppUrgentAlert({
      phoneNumber: effectiveWhatsAppPhone,
      senderName: 'MailBridge AI',
      subject: title,
      summary: text,
      actionRequired: '',
      priority: 'important',
      whatsappSummary: text,
      callmebotApiKey,
    });

    await persistAlertEntry({
      messageId: messageId || `direct_${Date.now()}`,
      channel: 'whatsapp',
      priority: 'important',
      title,
      body: text.slice(0, 680),
      status: res.status,
      errorDetail: res.error || '',
    });

    return {
      status: res.status,
      error: res.error,
    };
  };

  const handlePushSummariesToChat = async () => {
    if (insights.length === 0) {
      await handleAnalyzeUnprocessed();
      return;
    }
    setWhatsappPreviewMessages((prev) => {
      const existingIds = new Set(prev.map((m) => m.messageId).filter(Boolean));
      const additions: WhatsAppPreviewMessage[] = [];
      for (const item of insights.slice(0, 10)) {
        if (existingIds.has(item.messageId)) continue;
        const formatted =
          analysisExtrasMap[item.messageId]?.whatsappSummary ||
          formatEmailForWhatsApp({
            priority: item.priority,
            senderName: item.senderName,
            subject: item.subject,
            summary: item.summary,
            actionRequired: item.actionRequired,
            deadline: item.deadline,
          });
        additions.push({
          id: `wa_sync_${item.messageId}_${Date.now()}`,
          direction: 'outbound',
          title: `${item.senderName}: ${item.subject}`,
          text: formatted,
          whatsappText: formatted,
          status: hasAutoDeliveryApi ? 'ready' : 'self-chat ready',
          timestampIso: new Date().toISOString(),
          messageId: item.messageId,
          priority: item.priority,
        });
      }
      return [...prev, ...additions].slice(-50);
    });
  };

  const handleAnalyzeUnprocessed = async () => {
    const queue = emails.filter((e) => !insightsMap[e.messageId]).slice(0, 5);
    if (queue.length === 0) return;
    setAnalyzingBatch(true);
    try {
      for (const email of queue) {
        await handleAnalyzeSingleEmail(email);
      }
    } finally {
      setAnalyzingBatch(false);
    }
  };

  const handleSaveWhatsApp = async (phone: string, optIn: boolean, botKeyOverride?: string) => {
    const activeBotKey = botKeyOverride !== undefined ? botKeyOverride : callmebotApiKey;
    if (!optIn) {
      const nextCfg: Omit<WhatsAppConfig, 'uid' | 'updatedAt'> = {
        phoneNumber: phone.trim(),
        verified: false,
        verificationStatus: 'disabled',
        optInGranted: false,
        lastTestStatus: 'Disabled by user',
      };
      if (authUser && !isDemoMode) {
        await saveWhatsAppConfig(authUser.uid, nextCfg);
      }
      setWhatsappConfig({ uid: authUser?.uid || 'demo_user', ...nextCfg });
      return { configured: hasAutoDeliveryApi, status: 'disabled' };
    }

    const res = await verifyWhatsAppRecipient(phone, activeBotKey);
    const nextCfg: Omit<WhatsAppConfig, 'uid' | 'updatedAt'> = {
      phoneNumber: phone.trim(),
      verified: res.status === 'verified',
      verificationStatus:
        res.status === 'verified'
          ? 'verified'
          : res.configured
            ? 'pending_verification'
            : 'unconfigured',
      optInGranted: optIn,
      lastTestStatus: res.error || res.status,
    };

    if (authUser && !isDemoMode) {
      await saveWhatsAppConfig(authUser.uid, nextCfg);
    }
    setWhatsappConfig({ uid: authUser?.uid || 'demo_user', ...nextCfg });
    return res;
  };

  const handleCompleteOnboarding = async (input: {
    aiConsentGranted: boolean;
    focusCategories: string[];
    prioritySenders: string[];
    sensitivity: SensitivityMode;
  }) => {
    if (!authUser) return;
    const nextPrefs: Omit<UserPreferences, 'uid' | 'updatedAt'> = {
      focusCategories: input.focusCategories,
      prioritySenders: input.prioritySenders,
      sensitivity: input.sensitivity,
      quietHoursEnabled: preferences?.quietHoursEnabled ?? true,
      quietHoursStart: preferences?.quietHoursStart ?? '22:00',
      quietHoursEnd: preferences?.quietHoursEnd ?? '07:00',
      pushAlertsEnabled: preferences?.pushAlertsEnabled ?? true,
      whatsappAlertsEnabled: Boolean(whatsappConfig?.optInGranted),
    };

    try {
      await Promise.race([
        Promise.all([
          updateUserProfileFields(authUser.uid, {
            aiConsentGranted: input.aiConsentGranted,
            onboardingCompleted: true,
          }),
          saveUserPreferences(authUser.uid, nextPrefs),
        ]),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Firestore save timed out')), 4000)
        ),
      ]);
    } catch (err) {
      console.warn('Continuing to dashboard despite Firestore onboarding write issue:', err);
    }

    setProfile((prev) =>
      prev
        ? { ...prev, aiConsentGranted: input.aiConsentGranted, onboardingCompleted: true }
        : {
            uid: authUser.uid,
            email: authUser.email || '',
            displayName: authUser.displayName || 'MailBridge User',
            onboardingCompleted: true,
            gmailConnected: Boolean(gmailToken),
            aiConsentGranted: input.aiConsentGranted,
            darkMode,
          }
    );
    setPreferences({ uid: authUser.uid, ...nextPrefs });
  };

  const handleToggleDarkMode = async (next: boolean) => {
    setDarkMode(next);
    if (authUser && !isDemoMode) {
      await updateUserProfileFields(authUser.uid, { darkMode: next });
      setProfile((prev) => (prev ? { ...prev, darkMode: next } : prev));
    }
  };

  const handleGrantConsent = async () => {
    if (authUser && !isDemoMode) {
      await updateUserProfileFields(authUser.uid, { aiConsentGranted: true });
    }
    setProfile((prev) => (prev ? { ...prev, aiConsentGranted: true } : prev));
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F7FB] dark:bg-[#0B1120]">
        <MailBridgeLogo size={52} className="animate-pulse" />
      </div>
    );
  }

  // Render Onboarding until completed or Demo Mode entered
  if (!isDemoMode && (!authUser || !profile?.onboardingCompleted)) {
    return (
      <OnboardingFlow
        isAuthenticated={Boolean(authUser)}
        userEmail={authUser?.email ?? null}
        gmailConnected={Boolean(gmailToken)}
        whatsappConfiguredOnServer={hasAutoDeliveryApi}
        defaultWhatsAppPhone={defaultWhatsAppPhone}
        onGoogleSignIn={handleGoogleSignIn}
        onConnectGmail={handleConnectGmail}
        onEnterDemoMode={handleEnterDemoMode}
        onSaveWhatsAppSetup={handleSaveWhatsApp}
        onCompleteOnboarding={handleCompleteOnboarding}
      />
    );
  }

  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'Home', icon: <Home className="h-5 w-5" /> },
    { id: 'inbox', label: 'Inbox', icon: <Inbox className="h-5 w-5" /> },
    { id: 'chat', label: 'Chat', icon: <MessageSquare className="h-5 w-5" /> },
    { id: 'insights', label: 'AI Insights', icon: <Sparkles className="h-5 w-5" /> },
    { id: 'alerts', label: 'Alerts', icon: <Bell className="h-5 w-5" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="h-5 w-5" /> },
  ];

  return (
    <div className="min-h-screen bg-[#F5F7FB] text-slate-900 dark:bg-[#0B1120] dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 bg-white px-4 py-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3 px-2">
          <MailBridgeLogo size={36} />
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            MailBridge AI
          </span>
        </div>

        <nav className="mt-8 flex-1 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#174EA6] text-white dark:bg-[#00BCD4] dark:text-slate-950'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="px-2">
            <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
              {profile?.displayName || 'User'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {isDemoMode ? 'Sample Demo Mode' : profile?.email}
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleToggleDarkMode(!darkMode)}
            className="mt-3 w-full min-h-[40px] flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            <span>{darkMode ? 'Switch to Light' : 'Switch to Dark'}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 pb-20 lg:pb-10">
        {/* Compact Top Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 bg-white/90 px-4 sm:px-8 h-14 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex items-center gap-2.5 lg:hidden">
            <MailBridgeLogo size={28} />
            <span className="font-display text-base font-bold text-slate-900 dark:text-white whitespace-nowrap">
              MailBridge AI
            </span>
          </div>

          <div className="hidden lg:block text-sm font-semibold text-slate-800 dark:text-slate-200 capitalize">
            {activeTab === 'insights'
              ? 'AI Insights & Deadlines'
              : activeTab === 'chat'
                ? 'MailBridge Chat & WhatsApp Bridge'
                : activeTab}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isDemoMode && (
              <span className="text-xs font-medium text-amber-700 dark:text-amber-400 mr-2 whitespace-nowrap">
                Demo Data
              </span>
            )}
            <button
              type="button"
              onClick={() => (gmailToken || isDemoMode ? refreshGmailInbox() : handleConnectGmail())}
              disabled={loadingEmails}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[#174EA6] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#133f87] disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingEmails ? 'animate-spin' : ''}`} />
              {gmailToken || isDemoMode ? 'Sync Inbox' : 'Connect Gmail'}
            </button>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 sm:px-8 py-6">
          {activeTab === 'home' && (
            <HomeDashboard
              displayName={profile?.displayName || 'there'}
              isDemoMode={isDemoMode}
              gmailConnected={Boolean(gmailToken)}
              aiConsentGranted={Boolean(profile?.aiConsentGranted)}
              emails={emails}
              insightsMap={insightsMap}
              alerts={alerts}
              analyzingBatch={analyzingBatch}
              generatingDigest={generatingDigest}
              whatsappPhone={effectiveWhatsAppPhone}
              onNavigate={setActiveTab}
              onSelectEmail={(msgId) => {
                setSelectedMessageId(msgId);
                setActiveTab('inbox');
              }}
              onAnalyzeUnprocessed={handleAnalyzeUnprocessed}
              onSendDailyDigest={() => handleGenerateDailyDigest(true)}
              onConnectGmail={handleConnectGmail}
            />
          )}

          {activeTab === 'inbox' && (
            <SmartInboxView
              isDemoMode={isDemoMode}
              gmailConnected={Boolean(gmailToken)}
              aiConsentGranted={Boolean(profile?.aiConsentGranted)}
              emails={emails}
              insightsMap={insightsMap}
              analysisExtrasMap={analysisExtrasMap}
              whatsappPhone={effectiveWhatsAppPhone}
              selectedMessageId={selectedMessageId}
              loadingEmails={loadingEmails}
              emailError={emailError}
              analyzingMessageId={analyzingMessageId}
              sendingWhatsAppId={sendingWhatsAppId}
              onSelectEmail={setSelectedMessageId}
              onRefreshInbox={() => refreshGmailInbox()}
              onConnectGmail={handleConnectGmail}
              onAnalyzeEmail={handleAnalyzeSingleEmail}
              onAnalyzeCustomEmail={handleAnalyzeCustomEmail}
              onSendToWhatsApp={handleSendEmailSummaryToWhatsApp}
              onOpenInChat={(email, insight) => {
                const formatted =
                  analysisExtrasMap[email.messageId]?.whatsappSummary ||
                  formatEmailForWhatsApp({
                    priority: insight.priority,
                    senderName: email.senderName,
                    subject: email.subject,
                    summary: insight.summary,
                    actionRequired: insight.actionRequired,
                    deadline: insight.deadline,
                  });
                setWhatsappPreviewMessages((prev) => {
                  const nextEntry: WhatsAppPreviewMessage = {
                    id: `wa_msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                    direction: 'outbound',
                    title: `${email.senderName}: ${email.subject}`,
                    text: formatted,
                    whatsappText: formatted,
                    status: hasAutoDeliveryApi ? 'ready' : 'self-chat ready',
                    timestampIso: new Date().toISOString(),
                    messageId: email.messageId,
                    priority: insight.priority,
                  };
                  const filtered = prev.filter((m) => m.messageId !== email.messageId);
                  return [...filtered.slice(-49), nextEntry];
                });
                setActiveTab('chat');
              }}
              onGrantConsent={handleGrantConsent}
            />
          )}

          {activeTab === 'chat' && (
            <MailBridgeChatView
              backendHealth={backendHealth}
              whatsappPhone={effectiveWhatsAppPhone}
              hasAutoDeliveryApi={hasAutoDeliveryApi}
              emails={emails}
              insights={insights}
              messages={whatsappPreviewMessages}
              analyzingBatch={analyzingBatch}
              generatingDigest={generatingDigest}
              onSendChatMessage={handleSendChatMessage}
              onSendDirectToWhatsApp={handleSendDirectToWhatsApp}
              onPushSummariesToChat={handlePushSummariesToChat}
              onSendDailyDigest={() => handleGenerateDailyDigest(true)}
              onClearChat={() => setWhatsappPreviewMessages([])}
              onOpenEmail={(msgId) => {
                setSelectedMessageId(msgId);
                setActiveTab('inbox');
              }}
              onNavigateToAlerts={() => setActiveTab('alerts')}
            />
          )}

          {activeTab === 'insights' && (
            <AiInsightsView
              insights={insights}
              reminders={reminders}
              onToggleActionCompleted={async (messageId, completed) => {
                if (authUser && !isDemoMode) {
                  await toggleActionCompleted(authUser.uid, messageId, completed);
                } else {
                  setInsights((prev) =>
                    prev.map((i) =>
                      i.messageId === messageId ? { ...i, actionCompleted: completed } : i
                    )
                  );
                }
              }}
              onCreateReminder={async (input) => {
                if (authUser && !isDemoMode) {
                  await createDeadlineReminder(authUser.uid, input);
                } else {
                  setReminders((prev) => [
                    {
                      id: `demo_rem_${Date.now()}`,
                      uid: 'demo_user',
                      ...input,
                      completed: false,
                    },
                    ...prev,
                  ]);
                  setInsights((prev) =>
                    prev.map((i) =>
                      i.messageId === input.messageId ? { ...i, reminderCreated: true } : i
                    )
                  );
                }
              }}
              onToggleReminderCompleted={async (reminderId, completed) => {
                if (authUser && !isDemoMode) {
                  await toggleReminderCompleted(authUser.uid, reminderId, completed);
                } else {
                  setReminders((prev) =>
                    prev.map((r) => (r.id === reminderId ? { ...r, completed } : r))
                  );
                }
              }}
              onOpenEmail={(msgId) => {
                setSelectedMessageId(msgId);
                setActiveTab('inbox');
              }}
            />
          )}

          {activeTab === 'alerts' && (
            <AlertsView
              backendHealth={backendHealth}
              whatsappConfig={whatsappConfig}
              preferences={preferences}
              alerts={alerts}
              whatsappPreviewMessages={whatsappPreviewMessages}
              generatingDigest={generatingDigest}
              callmebotApiKey={callmebotApiKey}
              autoSendScope={autoSendScope}
              n8nConfig={n8nConfig}
              onSaveN8nConfig={(nextConfig) => {
                setN8nConfig(nextConfig);
                saveStoredN8nConfig(activeStorageUid, nextConfig);
              }}
              onTestN8nWebhook={async (configToTest) => {
                const testSummary =
                  'This is a live test summary from MailBridge AI to verify your n8n -> WhatsApp workflow.';
                const whatsappText = formatEmailForWhatsApp({
                  priority: 'urgent',
                  senderName: 'MailBridge AI Test',
                  subject: 'n8n WhatsApp Integration Connected',
                  summary: testSummary,
                  actionRequired: 'No action required — your n8n webhook is working.',
                });
                const res = await sendToN8nWebhook(configToTest, {
                  event: 'test_ping',
                  messageId: 'test_n8n_ping',
                  senderName: 'MailBridge AI Test',
                  subject: 'n8n WhatsApp Integration Connected',
                  priority: 'urgent',
                  summary: testSummary,
                  actionRequired: 'No action required — your n8n webhook is working.',
                  deadline: null,
                  whatsappText,
                  recipientPhone: effectiveWhatsAppPhone,
                  sentAt: new Date().toISOString(),
                });
                await persistAlertEntry({
                  messageId: 'test_n8n_ping',
                  channel: 'whatsapp',
                  priority: 'urgent',
                  title: 'Test n8n Webhook -> WhatsApp',
                  body: whatsappText,
                  status: res.status,
                  errorDetail: res.error || '',
                });
                return res;
              }}
              onSaveCallMeBotKey={(key) => {
                setCallmebotApiKey(key);
                saveStoredCallMeBotKey(activeStorageUid, key);
              }}
              onChangeAutoSendScope={(scope) => {
                setAutoSendScope(scope);
                saveStoredAutoSendScope(activeStorageUid, scope);
              }}
              onOpenChatTab={() => setActiveTab('chat')}
              onSaveWhatsApp={handleSaveWhatsApp}
              onSendDailyDigest={() => handleGenerateDailyDigest(true)}
              onSimulateWhatsAppCommand={handleSimulateWhatsAppCommand}
              onTestPushNotification={async () => {
                const status = await triggerBrowserUrgentNotification(
                  'MailBridge AI — Urgent Alert Test',
                  'This simulates how urgent Gmail alerts surface immediately on your device.'
                );
                const logEntry: Omit<AlertLog, 'id' | 'uid' | 'createdAt'> = {
                  messageId: 'test_push_alert',
                  channel: 'push',
                  priority: 'urgent',
                  title: 'Test Urgent Mobile Push Notification',
                  body: 'Triggered manually from Alerts tab.',
                  status,
                  errorDetail:
                    status === 'failed'
                      ? 'Browser notification permission was denied or unsupported.'
                      : '',
                };
                if (authUser && !isDemoMode) {
                  await recordAlertLog(authUser.uid, logEntry);
                } else {
                  setAlerts((prev) => [
                    { ...logEntry, uid: 'demo_user', createdAtIso: new Date().toISOString() },
                    ...prev,
                  ]);
                }
              }}
              onSendTestWhatsApp={async () => {
                const res = await sendWhatsAppUrgentAlert({
                  phoneNumber: effectiveWhatsAppPhone,
                  senderName: 'MailBridge AI Verification',
                  subject: 'Urgent Alert Channel Test',
                  summary: 'Your WhatsApp email summary channel is active.',
                  actionRequired: 'No action required — test notification.',
                  priority: 'urgent',
                  callmebotApiKey,
                });
                const logEntry: Omit<AlertLog, 'id' | 'uid' | 'createdAt'> = {
                  messageId: 'test_wa_alert',
                  channel: 'whatsapp',
                  priority: 'urgent',
                  title: 'Test WhatsApp Business Cloud API Alert',
                  body: 'Manual delivery test from Alerts screen.',
                  status: res.status,
                  errorDetail: res.error || '',
                };
                if (authUser && !isDemoMode) {
                  await recordAlertLog(authUser.uid, logEntry);
                } else {
                  setAlerts((prev) => [
                    { ...logEntry, uid: 'demo_user', createdAtIso: new Date().toISOString() },
                    ...prev,
                  ]);
                }
                return res;
              }}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              profile={profile}
              preferences={preferences}
              isDemoMode={isDemoMode}
              darkMode={darkMode}
              autoSendScope={autoSendScope}
              onChangeAutoSendScope={(scope) => {
                setAutoSendScope(scope);
                saveStoredAutoSendScope(activeStorageUid, scope);
              }}
              onToggleDarkMode={handleToggleDarkMode}
              onToggleAiConsent={async (granted) => {
                if (authUser && !isDemoMode) {
                  await updateUserProfileFields(authUser.uid, { aiConsentGranted: granted });
                }
                setProfile((prev) => (prev ? { ...prev, aiConsentGranted: granted } : prev));
              }}
              onSavePreferences={async (prefs) => {
                if (authUser && !isDemoMode) {
                  await saveUserPreferences(authUser.uid, prefs);
                }
                setPreferences({ uid: authUser?.uid || 'demo_user', ...prefs });
              }}
              onDisconnectGmail={async () => {
                if (authUser) {
                  await updateUserProfileFields(authUser.uid, { gmailConnected: false });
                }
                await signOutAccount();
                setGmailToken(null);
                setEmails([]);
              }}
              onDeleteAllData={async () => {
                if (authUser) {
                  await deleteAllUserStoredData(authUser.uid);
                }
                await signOutAccount();
                setGmailToken(null);
                setEmails([]);
                setInsights([]);
                setReminders([]);
                setAlerts([]);
              }}
              onExitDemoMode={() => {
                setIsDemoMode(false);
                setEmails([]);
                setInsights([]);
                setReminders([]);
                setAlerts([]);
                setProfile(null);
              }}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation (6 Tabs: Home | Inbox | Chat | AI Insights | Alerts | Settings) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-6 h-16 border-t border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 lg:hidden"
      >
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                active
                  ? 'text-[#174EA6] dark:text-[#00BCD4]'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {item.icon}
              <span className="truncate max-w-full px-1">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MailBridgeShell />
    </ErrorBoundary>
  );
}
