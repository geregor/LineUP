import { HttpClient } from '@/lib/http-client';
import { SuccessResponse } from '@/types/api';

export class NotificationsApi {
  constructor(private readonly client: HttpClient) {}

  sendTest() {
    return this.client.post<SuccessResponse>('/notifications/test', {});
  }
}
