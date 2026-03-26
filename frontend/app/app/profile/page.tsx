'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { useApiFactory } from '@/hooks/use-api-factory';
import { AuthStore } from '@/lib/auth-store';
import { getReadableApiError } from '@/lib/api-error';
import { User } from '@/types/api';
import { GoogleCalendarUseCase } from '@/use-cases/google-calendar-use-case';
import styles from './page.module.scss';

export default function ProfilePage() {
  const authorized = useAuthGuard();
  const router = useRouter();
  const { authApi, googleCalendarApi } = useApiFactory();
  const [user, setUser] = useState<User | null>(null);
  const [calendarStatus, setCalendarStatus] = useState<{
    connected: boolean;
    googleEmail: string | null;
    calendarId: string | null;
    lastSyncedAt: string | null;
  } | null>(null);
  const [calendarMessage, setCalendarMessage] = useState<string | null>(null);
  const googleCalendar = useMemo(() => new GoogleCalendarUseCase(googleCalendarApi), [googleCalendarApi]);

  useEffect(() => {
    if (!authorized) return;
    void Promise.all([authApi.me(), googleCalendar.status()])
      .then(([me, status]) => {
        setUser(me);
        setCalendarStatus(status);
      })
      .catch(() => null);
  }, [authorized, authApi, googleCalendar]);

  useEffect(() => {
    const state = new URLSearchParams(window.location.search).get('googleCalendar');
    if (state === 'connected') {
      setCalendarMessage('Google Calendar подключен.');
      void googleCalendar.status().then(setCalendarStatus).catch(() => null);
    }
  }, [googleCalendar]);

  async function logout() {
    const refreshToken = AuthStore.getRefreshToken();
    try {
      if (refreshToken) {
        await authApi.logout({ refreshToken });
      }
    } catch {
      // Ignore logout transport errors and clear local session anyway.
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
      setCalendarMessage(getReadableApiError(error, 'Не удалось начать подключение Google Calendar.'));
    }
  }

  async function syncGoogleCalendar() {
    setCalendarMessage(null);
    try {
      const result = await googleCalendar.syncCalendar();
      setCalendarMessage(
        `Синхронизация завершена: создано ${result.created}, обновлено ${result.updated}, удалено ${result.deleted}.`,
      );
      setCalendarStatus(await googleCalendar.status());
    } catch (error) {
      setCalendarMessage(getReadableApiError(error, 'Не удалось выполнить синхронизацию.'));
    }
  }

  async function disconnectGoogleCalendar() {
    setCalendarMessage(null);
    try {
      await googleCalendar.disconnect();
      setCalendarStatus({ connected: false, googleEmail: null, calendarId: null, lastSyncedAt: null });
      setCalendarMessage('Google Calendar отключен.');
    } catch (error) {
      setCalendarMessage(getReadableApiError(error, 'Не удалось отключить Google Calendar.'));
    }
  }

  return (
    <div className={styles.page}>
      <h1>Профиль</h1>
      <section className={styles.card}>
        <p>Имя: {user?.name ?? '-'}</p>
        <p>Почта: {user?.email ?? '-'}</p>
        <p>Часовой пояс: {user?.timezone ?? '-'}</p>
        <button onClick={logout}>Выйти</button>
      </section>
      <section className={styles.card}>
        <h2>Google Calendar</h2>
        <p>Статус: {calendarStatus?.connected ? 'подключен' : 'не подключен'}</p>
        <p>Google-почта: {calendarStatus?.googleEmail ?? '-'}</p>
        <p>Календарь: {calendarStatus?.calendarId ?? '-'}</p>
        <p>Последняя синхронизация: {calendarStatus?.lastSyncedAt ? new Date(calendarStatus.lastSyncedAt).toLocaleString('ru-RU') : '-'}</p>
        <div className={styles.actions}>
          {calendarStatus?.connected ? (
            <>
              <button onClick={syncGoogleCalendar}>Синхронизировать сейчас</button>
              <button className={styles.secondary} onClick={disconnectGoogleCalendar}>Отключить</button>
            </>
          ) : (
            <button onClick={connectGoogleCalendar}>Подключить Google Calendar</button>
          )}
        </div>
        {calendarMessage && <p className={styles.message}>{calendarMessage}</p>}
      </section>
    </div>
  );
}
