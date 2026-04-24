import { HttpClient } from '@/lib/http-client';
import { User } from '@/types/api';

export class UsersApi {
  constructor(private readonly client: HttpClient) {}

  me() {
    return this.client.get<User>('/users/me');
  }

  update(input: Partial<{
    name: string;
    timezone: string;
    notificationsEnabled: boolean;
    notificationHoursBefore: number;
    preferredDayStart: string | null;
    preferredDayEnd: string | null;
  }>) {
    return this.client.patch<User>('/users/me', input);
  }
}
