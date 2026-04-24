'use client';

import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { useApiFactory } from '@/hooks/use-api-factory';
import { AuthStore } from '@/lib/auth-store';
import { getReadableApiError } from '@/lib/api-error';
import { User } from '@/types/api';
import { GoogleCalendarUseCase } from '@/use-cases/google-calendar-use-case';
import { Sk } from '@/components/ui/Skeleton';
import styles from './page.module.scss';

function toTimeInput(apiTime: string | null | undefined): string {
  if (!apiTime) return '';
  return apiTime.slice(0, 5);
}

function calcFreeHours(start: string, end: string): number | null {
  if (!start || !end) return null;
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  const total = (eh * 60 + (em ?? 0)) - (sh * 60 + (sm ?? 0));
  return total > 0 ? Math.round(total / 60 * 10) / 10 : null;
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

export default function ProfilePage() {
  const authorized = useAuthGuard();
  const router = useRouter();
  const { authApi, usersApi, googleCalendarApi, notificationsApi } = useApiFactory();
  const [user, setUser] = useState<User | null>(null);
  const [calendarStatus, setCalendarStatus] = useState<{
    connected: boolean;
    googleEmail: string | null;
    calendarId: string | null;
    lastSyncedAt: string | null;
  } | null>(null);
  const [calendarMessage, setCalendarMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [syncLoading, setSyncLoading] = useState(false);
  const googleCalendar = useMemo(() => new GoogleCalendarUseCase(googleCalendarApi), [googleCalendarApi]);

  // Work hours state
  const [dayStart, setDayStart] = useState('');
  const [dayEnd, setDayEnd] = useState('');
  const [savedDayStart, setSavedDayStart] = useState('');
  const [savedDayEnd, setSavedDayEnd] = useState('');
  const [workHoursLoading, setWorkHoursLoading] = useState(false);
  const [workHoursMessage, setWorkHoursMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const workHoursDirty = (dayStart !== savedDayStart || dayEnd !== savedDayEnd) && (!!dayStart && !!dayEnd);

  // Notifications state
  const [notifEnabled, setNotifEnabled] = useState(true);
  const [notifHours, setNotifHours] = useState(24);
  const [savedNotifEnabled, setSavedNotifEnabled] = useState(true);
  const [savedNotifHours, setSavedNotifHours] = useState(24);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifTestLoading, setNotifTestLoading] = useState(false);
  const [notifMessage, setNotifMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const notifDirty = notifEnabled !== savedNotifEnabled || notifHours !== savedNotifHours;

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

  async function logout() {
    const refreshToken = AuthStore.getRefreshToken();
    try {
      if (refreshToken) await authApi.logout({ refreshToken });
    } catch {
      // Ignore transport errors, clear session anyway.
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

  async function disconnectGoogleCalendar() {
    setCalendarMessage(null);
    try {
      await googleCalendar.disconnect();
      setCalendarStatus({ connected: false, googleEmail: null, calendarId: null, lastSyncedAt: null });
      setCalendarMessage({ text: 'Google Calendar отключён.', type: 'success' });
    } catch (error) {
      setCalendarMessage({ text: getReadableApiError(error, 'Не удалось отключить Google Calendar.'), type: 'error' });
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
    } catch (error) {
      setNotifMessage({ text: getReadableApiError(error, 'Не удалось сохранить настройки.'), type: 'error' });
    } finally {
      setNotifLoading(false);
    }
  }

  if (!authorized || !user) return <ProfileSkeleton />;

  return (
    <div className={styles.page}>
      {/* ── Sticky top bar ── */}
      <div className={styles.topBar}>
        <div className={styles.topBarTitle}>Профиль</div>
        <div className={styles.spacer} />
        <button type="button" className={styles.logoutBtn} onClick={logout}>
          <IconLogOut size={15} />
          Выйти
        </button>
      </div>

      <div className={styles.content}>
        {/* ── Work hours card ── */}
        <form className={`${styles.card} ${styles.workHoursCard}`} onSubmit={saveWorkHours}>
          <div className={styles.cardTitleRow}>
            <div className={styles.cardTitle}>Рабочее время</div>
            <span className={`${styles.unsavedBadge} ${workHoursDirty ? styles.unsavedBadgeVisible : ''}`}>
              <span className={styles.unsavedDot} />
              Есть несохранённые изменения
            </span>
          </div>
          <p className={styles.workHoursHint}>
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

        {/* ── Notifications card ── */}
        <form className={styles.card} onSubmit={saveNotifications}>
          <div className={styles.cardTitleRow}>
            <div className={styles.cardTitle}>Уведомления о дедлайнах</div>
            <span className={`${styles.unsavedBadge} ${notifDirty ? styles.unsavedBadgeVisible : ''}`}>
              <span className={styles.unsavedDot} />
              Есть несохранённые изменения
            </span>
          </div>
          <p className={styles.workHoursHint}>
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

        <div className={styles.grid}>
          {/* ── Account card ── */}
          <div className={styles.card}>
            <div className={styles.cardTitle}>Аккаунт</div>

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
              <span className={styles.infoValue}>{user?.timezone ?? '—'}</span>
            </div>
          </div>

          {/* ── Google Calendar card ── */}
          <div className={styles.card}>
            <div className={styles.cardTitleRow}>
              <div className={styles.cardTitle}>Google Calendar</div>
              <span className={calendarStatus?.connected ? styles.statusOn : styles.statusOff}>
                {calendarStatus?.connected ? '● Подключён' : '● Не подключён'}
              </span>
            </div>

            {calendarStatus?.connected ? (
              <>
                <div className={styles.infoRow}>
                  <span className={styles.infoLabel}>Google-почта</span>
                  <span className={styles.infoValue}>{calendarStatus.googleEmail ?? '—'}</span>
                </div>
                <div className={styles.infoRow}>
                  <span className={styles.infoLabel}>Календарь</span>
                  <span className={styles.infoValue}>{calendarStatus.calendarId ?? '—'}</span>
                </div>
                <div className={styles.infoRow}>
                  <span className={styles.infoLabel}>Последняя синхронизация</span>
                  <span className={styles.infoValue}>
                    {calendarStatus.lastSyncedAt
                      ? new Date(calendarStatus.lastSyncedAt).toLocaleString('ru-RU')
                      : 'Ещё не выполнялась'}
                  </span>
                </div>
                <div className={styles.actions}>
                  <button type="button" className={styles.primaryBtn} onClick={syncGoogleCalendar} disabled={syncLoading}>
                    {syncLoading ? 'Синхронизация…' : 'Синхронизировать'}
                  </button>
                  <button type="button" className={styles.dangerBtn} onClick={disconnectGoogleCalendar}>
                    Отключить
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className={styles.calendarHint}>
                  Подключите Google Calendar, чтобы события из него автоматически появлялись в расписании.
                </div>
                <button type="button" className={styles.primaryBtn} onClick={connectGoogleCalendar}>
                  <IconGoogle size={16} />
                  Подключить Google Calendar
                </button>
              </>
            )}

            {calendarMessage && (
              <div className={calendarMessage.type === 'error' ? styles.errorBanner : styles.successBanner}>
                {calendarMessage.text}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ProfileSkeleton() {
  const card = (children: ReactNode) => (
    <div style={{ background: 'var(--surface)', borderRadius: 'var(--radius)', padding: '20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      {children}
    </div>
  );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '24px' }}>
      {/* top bar placeholder */}
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
        <Sk w={100} h={18} />
        <div style={{ flex: 1 }} />
        <Sk w={80} h={32} radius={8} />
      </div>
      {/* work hours card */}
      {card(<>
        <Sk w="35%" h={14} />
        <Sk w="80%" h={11} />
        <div style={{ display: 'flex', gap: 12 }}>
          <Sk w={120} h={36} radius={8} />
          <Sk w={120} h={36} radius={8} />
        </div>
        <Sk w={100} h={32} radius={8} />
      </>)}
      {/* notifications card */}
      {card(<>
        <Sk w="40%" h={14} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Sk w={40} h={22} radius={11} />
          <Sk w="30%" h={12} />
        </div>
        <Sk w={100} h={32} radius={8} />
      </>)}
      {/* account grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        {card(<>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <Sk w={52} h={52} radius={26} style={{ flexShrink: 0 }} />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Sk w="70%" h={14} />
              <Sk w="90%" h={11} />
            </div>
          </div>
          <Sk w="50%" h={11} />
        </>)}
        {card(<>
          <Sk w="60%" h={14} />
          <Sk w="80%" h={12} />
          <Sk w={120} h={32} radius={8} />
        </>)}
      </div>
    </div>
  );
}

function IconLogOut({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
      <polyline points="16 17 21 12 16 7"/>
      <line x1="21" y1="12" x2="9" y2="12"/>
    </svg>
  );
}

function IconGoogle({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
    </svg>
  );
}
