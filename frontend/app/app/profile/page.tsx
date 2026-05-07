'use client';

import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { useApiFactory } from '@/hooks/use-api-factory';
import { AuthStore } from '@/lib/auth-store';
import { getReadableApiError } from '@/lib/api-error';
import { User } from '@/types/api';
import { GoogleCalendarUseCase } from '@/use-cases/google-calendar-use-case';
import { Sk } from '@/components/ui/Skeleton';
import { useTheme } from '@/contexts/theme-context';
import styles from './page.module.scss';

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const padded = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

function formatEodDate(dateStr: string): string {
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const yKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
  if (dateStr === todayKey) return 'сегодня';
  if (dateStr === yKey) return 'вчера';
  const [y, m, d] = dateStr.split('-');
  return `${d}.${m}.${y}`;
}

function toTimeInput(apiTime: string | null | undefined): string {
  if (!apiTime) return '';
  return apiTime.slice(0, 5);
}

function calcFreeHours(start: string, end: string): number | null {
  if (!start || !end) return null;
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  const total = (eh * 60 + (em ?? 0)) - (sh * 60 + (sm ?? 0));
  return total > 0 ? Math.round((total / 60) * 10) / 10 : null;
}

function getInitials(name: string | undefined) {
  if (!name) return '?';
  return name
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0] ?? '')
    .join('')
    .toUpperCase();
}

function formatSyncTime(iso: string | null | undefined): string {
  if (!iso) return 'Ещё не выполнялась';
  const d = new Date(iso);
  const today = new Date();
  const isToday =
    d.getDate() === today.getDate() &&
    d.getMonth() === today.getMonth() &&
    d.getFullYear() === today.getFullYear();
  const time = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  return isToday ? `сегодня в ${time}` : d.toLocaleString('ru-RU');
}

export default function ProfilePage() {
  const authorized = useAuthGuard();
  const router = useRouter();
  const { authApi, usersApi, googleCalendarApi, notificationsApi } = useApiFactory();
  const { theme, setTheme } = useTheme();
  const [user, setUser] = useState<User | null>(null);
  const [calendarStatus, setCalendarStatus] = useState<{
    connected: boolean;
    googleEmail: string | null;
    calendarId: string | null;
    lastSyncedAt: string | null;
  } | null>(null);
  const [calendarMessage, setCalendarMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [syncLoading, setSyncLoading] = useState(false);
  const [importLoading, setImportLoading] = useState(false);
  const [clearLoading, setClearLoading] = useState(false);
  const [showDisconnectModal, setShowDisconnectModal] = useState(false);
  const [disconnectDeleteEvents, setDisconnectDeleteEvents] = useState(false);
  const [disconnectLoading, setDisconnectLoading] = useState(false);
  const googleCalendar = useMemo(() => new GoogleCalendarUseCase(googleCalendarApi), [googleCalendarApi]);

  // Saved indicator in topbar
  const [savedVisible, setSavedVisible] = useState(false);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function showSaved() {
    setSavedVisible(true);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => setSavedVisible(false), 4000);
  }

  // Work hours state
  const [dayStart, setDayStart] = useState('');
  const [dayEnd, setDayEnd] = useState('');
  const [savedDayStart, setSavedDayStart] = useState('');
  const [savedDayEnd, setSavedDayEnd] = useState('');
  const [workHoursLoading, setWorkHoursLoading] = useState(false);
  const [workHoursMessage, setWorkHoursMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const workHoursDirty = (dayStart !== savedDayStart || dayEnd !== savedDayEnd) && !!dayStart && !!dayEnd;

  // Notifications state
  const [notifEnabled, setNotifEnabled] = useState(true);
  const [notifHours, setNotifHours] = useState(24);
  const [savedNotifEnabled, setSavedNotifEnabled] = useState(true);
  const [savedNotifHours, setSavedNotifHours] = useState(24);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifTestLoading, setNotifTestLoading] = useState(false);
  const [notifMessage, setNotifMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const notifDirty = notifEnabled !== savedNotifEnabled || notifHours !== savedNotifHours;

  // Push notifications state
  const [pushPermission, setPushPermission] = useState<NotificationPermission>('default');
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushLoading, setPushLoading] = useState(false);
  const [pushTestLoading, setPushTestLoading] = useState(false);
  const [pushMessage, setPushMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    if (typeof Notification !== 'undefined') {
      setPushPermission(Notification.permission);
    }
    if ('serviceWorker' in navigator && typeof window !== 'undefined' && window.isSecureContext) {
      navigator.serviceWorker.ready
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => setPushSubscribed(!!sub))
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!authorized) return;
    void Promise.allSettled([authApi.me(), googleCalendar.status()]).then(([me, status]) => {
      if (me.status === 'fulfilled') {
        setUser(me.value);
        const start = toTimeInput(me.value.preferredDayStart);
        const end = toTimeInput(me.value.preferredDayEnd);
        setDayStart(start);
        setDayEnd(end);
        setSavedDayStart(start);
        setSavedDayEnd(end);
        const hours = me.value.notificationHoursBefore ?? 24;
        const enabled = me.value.notificationsEnabled ?? true;
        setNotifEnabled(enabled);
        setNotifHours(hours);
        setSavedNotifEnabled(enabled);
        setSavedNotifHours(hours);
      }
      if (status.status === 'fulfilled') setCalendarStatus(status.value);
    });
  }, [authorized, authApi, googleCalendar]);

  useEffect(() => {
    const state = new URLSearchParams(window.location.search).get('googleCalendar');
    if (state === 'connected') {
      setCalendarMessage({ text: 'Google Calendar успешно подключён.', type: 'success' });
      void googleCalendar.status().then(setCalendarStatus).catch(() => null);
    }
  }, [googleCalendar]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  async function logout() {
    const refreshToken = AuthStore.getRefreshToken();
    try {
      if (refreshToken) await authApi.logout({ refreshToken });
    } catch {
      // ignore transport errors
    } finally {
      AuthStore.clear();
      router.push('/login');
    }
  }

  async function connectGoogleCalendar() {
    setCalendarMessage(null);
    try {
      const response = await googleCalendar.connectUrl('/app/profile');
      window.location.href = response.authUrl;
    } catch (error) {
      setCalendarMessage({ text: getReadableApiError(error, 'Не удалось начать подключение Google Calendar.'), type: 'error' });
    }
  }

  async function clearGoogleCalendar() {
    setClearLoading(true);
    setCalendarMessage(null);
    try {
      const result = await googleCalendar.clearCalendar();
      setCalendarMessage({
        text: `Очистка завершена: удалено ${result.deleted} событий из Google Calendar.`,
        type: 'success',
      });
      setCalendarStatus(await googleCalendar.status());
    } catch (error) {
      setCalendarMessage({ text: getReadableApiError(error, 'Не удалось очистить Google Calendar.'), type: 'error' });
    } finally {
      setClearLoading(false);
    }
  }

  async function syncGoogleCalendar() {
    setSyncLoading(true);
    setCalendarMessage(null);
    try {
      const result = await googleCalendar.syncCalendar();
      setCalendarMessage({
        text: `Синхронизация завершена: создано ${result.created}, обновлено ${result.updated}, удалено ${result.deleted}.`,
        type: 'success',
      });
      setCalendarStatus(await googleCalendar.status());
    } catch (error) {
      setCalendarMessage({ text: getReadableApiError(error, 'Не удалось выполнить синхронизацию.'), type: 'error' });
    } finally {
      setSyncLoading(false);
    }
  }

  async function importGoogleTasks() {
    setImportLoading(true);
    setCalendarMessage(null);
    try {
      const result = await googleCalendar.importTasks();
      setCalendarMessage({
        text: `Импорт завершён: новых задач ${result.imported}, обновлено ${result.updated}, закрыто прошлых ${result.completedPast}, конфликтных будущих ${result.futureConflicts}.`,
        type: 'success',
      });
      setCalendarStatus(await googleCalendar.status());
    } catch (error) {
      setCalendarMessage({ text: getReadableApiError(error, 'Не удалось импортировать события Google Calendar.'), type: 'error' });
    } finally {
      setImportLoading(false);
    }
  }

  async function confirmDisconnect() {
    setDisconnectLoading(true);
    setCalendarMessage(null);
    try {
      await googleCalendar.disconnect();
      setCalendarStatus({ connected: false, googleEmail: null, calendarId: null, lastSyncedAt: null });
      setCalendarMessage({ text: 'Google Calendar отключён.', type: 'success' });
      setShowDisconnectModal(false);
      setDisconnectDeleteEvents(false);
    } catch (error) {
      setCalendarMessage({ text: getReadableApiError(error, 'Не удалось отключить Google Calendar.'), type: 'error' });
    } finally {
      setDisconnectLoading(false);
    }
  }

  async function saveWorkHours(e: React.FormEvent) {
    e.preventDefault();
    if (!dayStart || !dayEnd) {
      setWorkHoursMessage({ text: 'Укажите оба значения времени.', type: 'error' });
      return;
    }
    if (dayStart >= dayEnd) {
      setWorkHoursMessage({ text: 'Время начала должно быть раньше окончания.', type: 'error' });
      return;
    }
    setWorkHoursLoading(true);
    setWorkHoursMessage(null);
    try {
      const updated = await usersApi.update({
        preferredDayStart: `${dayStart}:00`,
        preferredDayEnd: `${dayEnd}:00`,
      });
      setUser(updated);
      setSavedDayStart(dayStart);
      setSavedDayEnd(dayEnd);
      setWorkHoursMessage({ text: 'Рабочее время обновлено.', type: 'success' });
      showSaved();
    } catch (error) {
      setWorkHoursMessage({ text: getReadableApiError(error, 'Не удалось сохранить настройки.'), type: 'error' });
    } finally {
      setWorkHoursLoading(false);
    }
  }

  async function sendTestNotification() {
    setNotifTestLoading(true);
    setNotifMessage(null);
    try {
      await notificationsApi.sendTest();
      setNotifMessage({ text: `Тестовое письмо отправлено на ${user?.email ?? 'вашу почту'}.`, type: 'success' });
    } catch (error) {
      setNotifMessage({ text: getReadableApiError(error, 'Не удалось отправить тестовое письмо.'), type: 'error' });
    } finally {
      setNotifTestLoading(false);
    }
  }

  async function saveNotifications(e: React.FormEvent) {
    e.preventDefault();
    setNotifLoading(true);
    setNotifMessage(null);
    try {
      const updated = await usersApi.update({
        notificationsEnabled: notifEnabled,
        notificationHoursBefore: notifHours,
      });
      setUser(updated);
      setSavedNotifEnabled(notifEnabled);
      setSavedNotifHours(notifHours);
      setNotifMessage({ text: 'Настройки уведомлений сохранены.', type: 'success' });
      showSaved();
    } catch (error) {
      setNotifMessage({ text: getReadableApiError(error, 'Не удалось сохранить настройки.'), type: 'error' });
    } finally {
      setNotifLoading(false);
    }
  }

  async function enablePush() {
    setPushLoading(true);
    setPushMessage(null);
    try {
      if (typeof Notification === 'undefined' || !('serviceWorker' in navigator)) {
        setPushMessage({ text: 'Push-уведомления не поддерживаются вашим браузером.', type: 'error' });
        return;
      }
      if (Notification.permission === 'denied') {
        setPushMessage({ text: 'Уведомления заблокированы в настройках браузера.', type: 'error' });
        return;
      }
      const result = await Notification.requestPermission();
      setPushPermission(result);
      if (result !== 'granted') {
        setPushMessage({ text: 'Разрешение не получено.', type: 'error' });
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      console.log('[Push] SW scope:', reg.scope, '| active state:', reg.active?.state);

      const { key } = await notificationsApi.getVapidPublicKey();
      if (!key) { setPushMessage({ text: 'Сервер не поддерживает push-уведомления.', type: 'error' }); return; }

      const decodedKey = urlBase64ToUint8Array(key);
      console.log('[Push] VAPID key decoded:', decodedKey.length, 'bytes | first byte:', decodedKey[0]);

      const existing = await reg.pushManager.getSubscription();
      console.log('[Push] Existing subscription:', existing?.endpoint ?? 'none');

      const sub = existing ?? await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodedKey.buffer as ArrayBuffer,
      });
      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return;
      await notificationsApi.subscribePush({ endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth });
      setPushSubscribed(true);
      setPushMessage({ text: 'Push-уведомления включены.', type: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[Push] subscribe error:', err);
      setPushMessage({ text: `Не удалось подписаться: ${msg}`, type: 'error' });
    } finally {
      setPushLoading(false);
    }
  }

  async function disablePush() {
    setPushLoading(true);
    setPushMessage(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe();
        await notificationsApi.unsubscribePush({ endpoint });
      }
      setPushSubscribed(false);
      setPushMessage({ text: 'Push-уведомления отключены.', type: 'success' });
    } catch {
      setPushMessage({ text: 'Не удалось отключить push-уведомления.', type: 'error' });
    } finally {
      setPushLoading(false);
    }
  }

  async function sendTestPushNotification() {
    setPushTestLoading(true);
    setPushMessage(null);
    try {
      if (typeof Notification === 'undefined' || !('serviceWorker' in navigator)) {
        setPushMessage({ text: 'Push-уведомления не поддерживаются вашим браузером.', type: 'error' });
        return;
      }
      if (Notification.permission !== 'granted') {
        setPushMessage({ text: 'Сначала разрешите push-уведомления в браузере.', type: 'error' });
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (!sub || !pushSubscribed) {
        setPushMessage({ text: 'Сначала включите push-уведомления для этого браузера.', type: 'error' });
        return;
      }

      const result = await notificationsApi.sendPushTest();
      setPushMessage({ text: `Тестовое push-уведомление отправлено (${result.sent}).`, type: 'success' });
    } catch (error) {
      setPushMessage({ text: getReadableApiError(error, 'Не удалось отправить тестовое push-уведомление.'), type: 'error' });
    } finally {
      setPushTestLoading(false);
    }
  }

  if (!authorized || !user) return <ProfileSkeleton />;

  return (
    <div className={styles.page}>
      {/* ── Disconnect modal ── */}
      {showDisconnectModal && (
        <div className={styles.modalOverlay} onClick={() => !disconnectLoading && setShowDisconnectModal(false)}>
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <div className={styles.modalIconWrap}>
                <IconAlertTriangle size={24} />
              </div>
              <div>
                <div className={styles.modalTitle}>Отключить Google Calendar?</div>
                <div className={styles.modalSub}>Это действие нельзя отменить</div>
              </div>
            </div>
            <div className={styles.modalWarning}>
              После отключения:
              <ul>
                <li>События из Google Calendar перестанут отображаться в LineUP</li>
                <li>Задачи LineUP больше не будут экспортироваться в Google</li>
                <li>Синхронизированные ранее события сохранятся в LineUP</li>
              </ul>
            </div>
            <label className={styles.modalCheckLabel}>
              <input
                type="checkbox"
                className={styles.modalCheck}
                checked={disconnectDeleteEvents}
                onChange={(e) => setDisconnectDeleteEvents(e.target.checked)}
              />
              Также удалить все импортированные события
            </label>
            <div className={styles.modalFooter}>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => setShowDisconnectModal(false)}
                disabled={disconnectLoading}
              >
                Отмена
              </button>
              <button
                type="button"
                className={styles.dangerBtn}
                onClick={confirmDisconnect}
                disabled={disconnectLoading}
              >
                {disconnectLoading ? 'Отключение…' : 'Да, отключить'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Sticky top bar ── */}
      <div className={styles.topBar}>
        <div className={styles.topBarTitle}>Профиль</div>
        <div className={styles.spacer} />
        <div className={`${styles.savedIndicator} ${savedVisible ? styles.savedIndicatorVisible : ''}`}>
          <span className={styles.savedDot} />
          Все изменения сохранены
        </div>
      </div>

      <div className={styles.content}>
        {/* ── ПРОФИЛЬ ── */}
        <section className={styles.section}>
          <div className={styles.sectionLabel}>Профиль</div>
          <div className={styles.card}>
            <div className={styles.userRow}>
              <div className={styles.avatar}>{getInitials(user?.name)}</div>
              <div>
                <div className={styles.userName}>{user?.name ?? '—'}</div>
                <div className={styles.userEmail}>{user?.email ?? '—'}</div>
              </div>
            </div>
            <div className={styles.divider} />
            <div className={styles.infoRow}>
              <span className={styles.infoLabel}>Часовой пояс</span>
              <span className={styles.infoValue}>
                <IconGlobe size={13} />
                {user?.timezone ?? '—'}
              </span>
            </div>
          </div>
        </section>

        {/* ── ИНТЕГРАЦИИ ── */}
        <section className={styles.section}>
          <div className={styles.sectionLabel}>Интеграции</div>

          {calendarStatus?.connected ? (
            <div className={styles.card}>
              <div className={styles.gcHeader}>
                <GoogleCalendarIcon size={40} />
                <div className={styles.gcHeaderText}>
                  <div className={styles.gcTitleRow}>
                    <div className={styles.cardTitle}>Google Calendar</div>
                    <span className={styles.connectedBadge}>
                      <IconCheck size={11} />
                      Подключён
                    </span>
                  </div>
                  <div className={styles.gcEmail}>{calendarStatus.googleEmail ?? '—'}</div>
                </div>
                <button
                  type="button"
                  className={styles.disconnectBtn}
                  onClick={() => setShowDisconnectModal(true)}
                >
                  <IconUnlink size={14} />
                  Отключить
                </button>
              </div>

              {/* Sync status */}
              <div className={`${styles.syncStatus} ${syncLoading || importLoading ? styles.syncStatusActive : ''}`}>
                {syncLoading || importLoading ? (
                  <IconSpinner size={16} />
                ) : (
                  <span className={styles.syncDot} />
                )}
                <div className={styles.syncText}>
                  <div className={styles.syncLabel}>
                    {importLoading ? 'Импортируем…' : syncLoading ? 'Синхронизация…' : 'Синхронизировано'}
                  </div>
                  <div className={styles.syncSub}>
                    {importLoading
                      ? 'Загружаем события Google Calendar в задачи LineUP'
                      : syncLoading
                        ? 'Отправляем задачи LineUP в Google Calendar'
                      : `Последняя синхронизация: ${formatSyncTime(calendarStatus.lastSyncedAt)}`}
                  </div>
                </div>
                {!syncLoading && !importLoading && (
                  <>
                    <button type="button" className={styles.secondaryBtn} onClick={syncGoogleCalendar} disabled={clearLoading || importLoading}>
                      <IconRefreshCw size={14} />
                      В Google
                    </button>
                    <button type="button" className={styles.secondaryBtn} onClick={importGoogleTasks} disabled={clearLoading || syncLoading}>
                      <IconRefreshCw size={14} />
                      Из Google
                    </button>
                    <button type="button" className={styles.outlineBtn} onClick={clearGoogleCalendar} disabled={clearLoading || syncLoading || importLoading} title="Удалить все события LineUP из Google Calendar">
                      {clearLoading ? 'Очищаем…' : 'Очистить'}
                    </button>
                  </>
                )}
              </div>

              {/* Calendar entry */}
              {calendarStatus.calendarId && (
                <div className={styles.calendarList}>
                  <div className={styles.calendarListLabel}>Активный календарь</div>
                  <div className={styles.calendarEntry}>
                    <span className={styles.calendarDot} style={{ background: '#4285F4' }} />
                    <span className={styles.calendarEntryName}>{calendarStatus.calendarId}</span>
                    <span className={styles.calendarPrimaryBadge}>Основной</span>
                  </div>
                </div>
              )}

              {calendarMessage && (
                <div className={calendarMessage.type === 'error' ? styles.errorBanner : styles.successBanner}>
                  {calendarMessage.text}
                </div>
              )}
            </div>
          ) : (
            <div className={styles.gcNotConnected}>
              <div className={styles.gcNotConnectedBody}>
                <GoogleCalendarIcon size={48} grayscale />
                <div className={styles.gcNotConnectedText}>
                  <div className={styles.cardTitle}>Google Calendar</div>
                  <div className={styles.gcNotConnectedStatus}>
                    <span className={styles.statusDotOff} />
                    Не подключён
                  </div>
                  <p className={styles.gcNotConnectedDesc}>
                    Подключите Google Calendar, чтобы автоматически синхронизировать события и учитывать их при планировании.
                  </p>
                  <ul className={styles.gcFeatureList}>
                    <li><IconCheck size={14} />Двусторонняя синхронизация в реальном времени</li>
                    <li><IconCheck size={14} />Автоматический учёт встреч при автопланировании</li>
                    <li><IconCheck size={14} />Безопасное OAuth-подключение, можно отключить в любой момент</li>
                  </ul>
                </div>
              </div>
              <div className={styles.gcNotConnectedFooter}>
                <button type="button" className={styles.gcConnectBtn} onClick={connectGoogleCalendar}>
                  <GoogleG size={18} />
                  Подключить Google Calendar
                </button>
              </div>
              {calendarMessage && (
                <div className={calendarMessage.type === 'error' ? styles.errorBanner : styles.successBanner}>
                  {calendarMessage.text}
                </div>
              )}
            </div>
          )}
        </section>

        {/* ── НАСТРОЙКИ ── */}
        <section className={styles.section}>
          <div className={styles.sectionLabel}>Настройки</div>

          <div className={`${styles.card} ${styles.appearanceCard}`}>
            <div>
              <div className={styles.cardTitle}>Внешний вид</div>
              <p className={styles.hint}>
                Переключите светлую или тёмную тему интерфейса. Настройка применяется сразу на этом устройстве.
              </p>
            </div>
            <div className={styles.themeSwitcher} role="group" aria-label="Выбор темы">
              <button
                type="button"
                className={`${styles.themeChoice} ${theme === 'light' ? styles.themeChoiceActive : ''}`}
                onClick={() => setTheme('light')}
                aria-pressed={theme === 'light'}
              >
                <IconSun size={16} />
                Светлая
              </button>
              <button
                type="button"
                className={`${styles.themeChoice} ${theme === 'dark' ? styles.themeChoiceActive : ''}`}
                onClick={() => setTheme('dark')}
                aria-pressed={theme === 'dark'}
              >
                <IconMoon size={16} />
                Тёмная
              </button>
            </div>
          </div>

          {/* Work hours */}
          <form className={`${styles.card} ${styles.workHoursCard}`} onSubmit={saveWorkHours}>
            <div className={styles.cardTitleRow}>
              <div className={styles.cardTitle}>Рабочее время</div>
              <span className={`${styles.unsavedBadge} ${workHoursDirty ? styles.unsavedBadgeVisible : ''}`}>
                <span className={styles.unsavedDot} />
                Есть несохранённые изменения
              </span>
            </div>
            <p className={styles.hint}>
              Автопланировщик размещает задачи только в этом диапазоне. Изменения вступят в силу при следующем запуске планирования.
            </p>
            <div className={styles.workHoursRow}>
              <div className={styles.workHoursField}>
                <label className={styles.workHoursLabel} htmlFor="profile-day-start">Начало дня</label>
                <input
                  id="profile-day-start"
                  className={styles.workHoursInput}
                  type="time"
                  value={dayStart}
                  onChange={(e) => setDayStart(e.target.value)}
                  required
                />
              </div>
              <div className={styles.workHoursSep}>—</div>
              <div className={styles.workHoursField}>
                <label className={styles.workHoursLabel} htmlFor="profile-day-end">Конец дня</label>
                <input
                  id="profile-day-end"
                  className={styles.workHoursInput}
                  type="time"
                  value={dayEnd}
                  onChange={(e) => setDayEnd(e.target.value)}
                  required
                />
              </div>
              {dayStart && dayEnd && calcFreeHours(dayStart, dayEnd) !== null && (
                <div className={styles.workHoursHintChip}>
                  {calcFreeHours(dayStart, dayEnd)} ч рабочего времени
                </div>
              )}
              <button type="submit" className={styles.primaryBtn} disabled={workHoursLoading} style={{ marginLeft: 'auto' }}>
                {workHoursLoading ? 'Сохраняем…' : 'Сохранить'}
              </button>
            </div>
            {workHoursMessage && (
              <div className={workHoursMessage.type === 'error' ? styles.errorBanner : styles.successBanner}>
                {workHoursMessage.text}
              </div>
            )}
          </form>

          {/* Notifications */}
          <form className={styles.card} onSubmit={saveNotifications}>
            <div className={styles.cardTitleRow}>
              <div className={styles.cardTitle}>Уведомления о дедлайнах</div>
              <span className={`${styles.unsavedBadge} ${notifDirty ? styles.unsavedBadgeVisible : ''}`}>
                <span className={styles.unsavedDot} />
                Есть несохранённые изменения
              </span>
            </div>
            <p className={styles.hint}>
              LineUP отправит письмо на вашу почту за указанное время до дедлайна задачи.
            </p>
            <div className={styles.notifRow}>
              <label className={styles.notifToggle}>
                <input
                  type="checkbox"
                  className={styles.notifCheckbox}
                  checked={notifEnabled}
                  onChange={(e) => setNotifEnabled(e.target.checked)}
                />
                <span className={styles.notifToggleLabel}>Включить email-уведомления</span>
              </label>
              {notifEnabled && (
                <div className={styles.workHoursField}>
                  <label className={styles.workHoursLabel} htmlFor="profile-notif-hours">За сколько часов</label>
                  <select
                    id="profile-notif-hours"
                    className={styles.notifSelect}
                    value={notifHours}
                    onChange={(e) => setNotifHours(Number(e.target.value))}
                  >
                    <option value={1}>за 1 час</option>
                    <option value={2}>за 2 часа</option>
                    <option value={4}>за 4 часа</option>
                    <option value={8}>за 8 часов</option>
                    <option value={24}>за 24 часа</option>
                    <option value={48}>за 2 дня</option>
                    <option value={72}>за 3 дня</option>
                    <option value={168}>за неделю</option>
                  </select>
                </div>
              )}
              <div className={styles.notifActions}>
                <button
                  type="button"
                  className={styles.testBtn}
                  disabled={notifTestLoading || !notifEnabled}
                  onClick={sendTestNotification}
                  title={!notifEnabled ? 'Включите уведомления, чтобы отправить тест' : undefined}
                >
                  {notifTestLoading ? 'Отправляем…' : 'Проверить на почту'}
                </button>
                <button type="submit" className={styles.primaryBtn} disabled={notifLoading}>
                  {notifLoading ? 'Сохраняем…' : 'Сохранить'}
                </button>
              </div>
            </div>
            {notifMessage && (
              <div className={notifMessage.type === 'error' ? styles.errorBanner : styles.successBanner}>
                {notifMessage.text}
              </div>
            )}
          </form>

          {typeof Notification !== 'undefined' && 'serviceWorker' in navigator && window.isSecureContext && (
            <div className={styles.pushBlock}>
              <div className={styles.pushBlockTitle}>Push-уведомления</div>
              <p className={styles.hint}>
                Получайте мгновенные уведомления о перегруженности и переносе задач прямо в браузере — даже когда вкладка закрыта.
              </p>
              <div className={styles.pushRow}>
                {pushPermission === 'denied' ? (
                  <span className={styles.pushBadgeDenied}>Заблокировано в браузере</span>
                ) : pushSubscribed ? (
                  <>
                    <span className={styles.pushBadgeOn}>✓ Включены</span>
                    <button
                      type="button"
                      className={styles.testBtn}
                      disabled={pushTestLoading || pushLoading}
                      onClick={() => void sendTestPushNotification()}
                    >
                      {pushTestLoading ? 'Отправляем…' : 'Тест push'}
                    </button>
                    <button type="button" className={styles.outlineBtn} disabled={pushLoading} onClick={() => void disablePush()}>
                      {pushLoading ? 'Отключаем…' : 'Отключить'}
                    </button>
                  </>
                ) : (
                  <button type="button" className={styles.primaryBtn} disabled={pushLoading} onClick={() => void enablePush()}>
                    {pushLoading ? 'Подключаем…' : 'Включить push-уведомления'}
                  </button>
                )}
              </div>
              {pushMessage && (
                <div className={pushMessage.type === 'error' ? styles.errorBanner : styles.successBanner}>
                  {pushMessage.text}
                </div>
              )}
            </div>
          )}

          {user?.lastEodRescheduleDate && (
            <div className={styles.eodRow}>
              <span className={styles.hint}>
                Последний автоматический пересчёт расписания:{' '}
                <strong>{formatEodDate(user.lastEodRescheduleDate)}</strong>
              </span>
            </div>
          )}

        </section>

        {/* ── АККАУНТ ── */}
        <section className={styles.section}>
          <div className={styles.sectionLabel}>Аккаунт</div>
          <div className={styles.card}>
            <div className={styles.logoutRow}>
              <div>
                <div className={styles.cardTitle}>Выйти из аккаунта</div>
                <div className={styles.hint} style={{ margin: 0 }}>Завершить текущую сессию на этом устройстве</div>
              </div>
              <button type="button" className={styles.logoutBtn} onClick={logout}>
                <IconLogOut size={15} />
                Выйти
              </button>
            </div>
          </div>
        </section>

        <div style={{ height: 24 }} />
      </div>
    </div>
  );
}

function ProfileSkeleton() {
  const card = (children: ReactNode) => (
    <div style={{ background: 'var(--surface)', borderRadius: 16, padding: '24px', display: 'flex', flexDirection: 'column', gap: 14, boxShadow: 'var(--shadow)' }}>
      {children}
    </div>
  );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, padding: '24px 32px' }}>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <Sk w={100} h={18} />
      </div>
      {card(<>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Sk w={56} h={56} radius={28} style={{ flexShrink: 0 }} />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Sk w="60%" h={16} />
            <Sk w="80%" h={12} />
          </div>
        </div>
        <Sk w="50%" h={12} />
      </>)}
      {card(<>
        <Sk w="50%" h={14} />
        <Sk w="85%" h={12} />
        <Sk w={160} h={36} radius={10} />
      </>)}
      {card(<>
        <Sk w="35%" h={14} />
        <Sk w="80%" h={11} />
        <div style={{ display: 'flex', gap: 12 }}>
          <Sk w={120} h={36} radius={8} />
          <Sk w={120} h={36} radius={8} />
        </div>
      </>)}
      {card(<>
        <Sk w="40%" h={14} />
        <div style={{ display: 'flex', gap: 12 }}>
          <Sk w={40} h={22} radius={11} />
          <Sk w="30%" h={12} />
        </div>
      </>)}
    </div>
  );
}

// ─── Icons ───────────────────────────────────────────────────────────────────

function IconLogOut({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}

function IconCheck({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function IconUnlink({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
      <line x1="2" y1="2" x2="22" y2="22" />
    </svg>
  );
}

function IconRefreshCw({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="23 4 23 10 17 10" />
      <polyline points="1 20 1 14 7 14" />
      <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
    </svg>
  );
}

function IconAlertTriangle({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  );
}

function IconSpinner({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ animation: 'lineup-spin 0.8s linear infinite' }}>
      <line x1="12" y1="2" x2="12" y2="6" />
      <line x1="12" y1="18" x2="12" y2="22" />
      <line x1="4.93" y1="4.93" x2="7.76" y2="7.76" />
      <line x1="16.24" y1="16.24" x2="19.07" y2="19.07" />
      <line x1="2" y1="12" x2="6" y2="12" />
      <line x1="18" y1="12" x2="22" y2="12" />
      <line x1="4.93" y1="19.07" x2="7.76" y2="16.24" />
      <line x1="16.24" y1="7.76" x2="19.07" y2="4.93" />
    </svg>
  );
}

function IconGlobe({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <line x1="2" y1="12" x2="22" y2="12" />
      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
    </svg>
  );
}

function IconSun({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  );
}

function IconMoon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12.8A8.5 8.5 0 1 1 11.2 3 6.5 6.5 0 0 0 21 12.8z" />
    </svg>
  );
}

function GoogleG({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
    </svg>
  );
}

function GoogleCalendarIcon({ size = 40, grayscale = false }: { size?: number; grayscale?: boolean }) {
  const filter = grayscale ? 'grayscale(1) opacity(0.4)' : undefined;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ filter, flexShrink: 0 }}>
      <rect x="3" y="4" width="18" height="17" rx="2" fill={grayscale ? '#aaa' : '#fff'} stroke={grayscale ? '#999' : '#dadce0'} strokeWidth="1.2" />
      <rect x="3" y="4" width="18" height="5" rx="2" fill={grayscale ? '#ccc' : '#1a73e8'} />
      <rect x="3" y="7" width="18" height="2" fill={grayscale ? '#ccc' : '#1a73e8'} />
      <rect x="7" y="2" width="2" height="4" rx="1" fill={grayscale ? '#999' : '#1a73e8'} />
      <rect x="15" y="2" width="2" height="4" rx="1" fill={grayscale ? '#999' : '#1a73e8'} />
      <text x="12" y="17.5" textAnchor="middle" fontFamily="sans-serif" fontSize="7" fontWeight="700" fill={grayscale ? '#999' : '#1a73e8'}>G</text>
    </svg>
  );
}
