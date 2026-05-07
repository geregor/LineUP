import { HttpClient } from '@/lib/http-client';
import {
  GoogleCalendarConnectUrl,
  GoogleCalendarImportResult,
  GoogleCalendarStatus,
  GoogleCalendarSyncResult,
  SuccessResponse,
} from '@/types/api';

export class GoogleCalendarApi {
  constructor(private readonly client: HttpClient) {}

  status() {
    return this.client.get<GoogleCalendarStatus>('/integrations/google/status');
  }

  connectUrl(returnPath = '/app/profile') {
    const params = new URLSearchParams({ returnPath });
    return this.client.get<GoogleCalendarConnectUrl>(`/integrations/google/connect-url?${params.toString()}`);
  }

  disconnect() {
    return this.client.post<SuccessResponse>('/integrations/google/disconnect', {});
  }

  syncCalendar() {
    return this.client.post<GoogleCalendarSyncResult>('/integrations/google/calendar/sync', {});
  }

  importTasks() {
    return this.client.post<GoogleCalendarImportResult>('/integrations/google/calendar/import', {});
  }

  clearCalendar() {
    return this.client.post<{ deleted: number }>('/integrations/google/calendar/clear', {});
  }
}
