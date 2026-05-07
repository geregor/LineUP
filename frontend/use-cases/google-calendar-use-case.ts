import { GoogleCalendarApi } from '@/lib/api/google-calendar-api';

export class GoogleCalendarUseCase {
  constructor(private readonly googleCalendarApi: GoogleCalendarApi) {}

  status() {
    return this.googleCalendarApi.status();
  }

  connectUrl(returnPath?: string) {
    return this.googleCalendarApi.connectUrl(returnPath);
  }

  disconnect() {
    return this.googleCalendarApi.disconnect();
  }

  syncCalendar() {
    return this.googleCalendarApi.syncCalendar();
  }

  importTasks() {
    return this.googleCalendarApi.importTasks();
  }

  clearCalendar() {
    return this.googleCalendarApi.clearCalendar();
  }
}
