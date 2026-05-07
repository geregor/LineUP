import { HttpClient } from '@/lib/http-client';
import { NotificationListResponse, SuccessResponse } from '@/types/api';

export class NotificationsApi {
  constructor(private readonly client: HttpClient) {}

  sendTest() {
    return this.client.post<SuccessResponse>('/notifications/test', {});
  }

  sendPushTest() {
    return this.client.post<SuccessResponse & { sent: number }>('/notifications/test-push', {});
  }

  list() {
    return this.client.get<NotificationListResponse>('/notifications');
  }

  markRead(id: string) {
    return this.client.post<SuccessResponse>(`/notifications/${id}/read`, {});
  }

  markAllRead() {
    return this.client.post<SuccessResponse>('/notifications/read-all', {});
  }

  getVapidPublicKey() {
    return this.client.get<{ key: string | null }>('/notifications/vapid-public-key');
  }

  subscribePush(body: { endpoint: string; p256dh: string; auth: string }) {
    return this.client.post<{ ok: boolean }>('/notifications/subscribe', body);
  }

  unsubscribePush(body: { endpoint: string }) {
    return this.client.delete<{ ok: boolean }>('/notifications/subscribe', body);
  }
}
