'use client';

import { useMemo } from 'react';
import { AuthStore } from '@/lib/auth-store';
import { HttpClient } from '@/lib/http-client';
import { AuthApi } from '@/lib/api/auth-api';
import { TasksApi } from '@/lib/api/tasks-api';
import { TimeBlocksApi } from '@/lib/api/time-blocks-api';
import { ScheduleApi } from '@/lib/api/schedule-api';
import { AnalyticsApi } from '@/lib/api/analytics-api';
import { GoogleCalendarApi } from '@/lib/api/google-calendar-api';
import { RecommendationsApi } from '@/lib/api/recommendations-api';
import { UsersApi } from '@/lib/api/users-api';
import { NotificationsApi } from '@/lib/api/notifications-api';
import { SearchApi } from '@/lib/api/search-api';
import { TagsApi } from '@/lib/api/tags-api';

export function useApiFactory() {
  const accessToken = AuthStore.getAccessToken();

  return useMemo(() => {
    const client = new HttpClient(accessToken);
    return {
      authApi: new AuthApi(client),
      usersApi: new UsersApi(client),
      tasksApi: new TasksApi(client),
      timeBlocksApi: new TimeBlocksApi(client),
      scheduleApi: new ScheduleApi(client),
      analyticsApi: new AnalyticsApi(client),
      recommendationsApi: new RecommendationsApi(client),
      googleCalendarApi: new GoogleCalendarApi(client),
      notificationsApi: new NotificationsApi(client),
      searchApi: new SearchApi(client),
      tagsApi: new TagsApi(client),
    };
  }, [accessToken]);
}
