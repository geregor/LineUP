import { HttpClient } from '@/lib/http-client';

export type TaskResult = {
  id: string;
  title: string;
  status: string;
  deadline: string | null;
};

export type TimeBlockResult = {
  id: string;
  title: string;
  type: string;
  startTime: string;
};

export type SearchResult = {
  tasks: TaskResult[];
  timeBlocks: TimeBlockResult[];
};

export class SearchApi {
  constructor(private readonly client: HttpClient) {}

  search(q: string) {
    return this.client.get<SearchResult>(`/search?q=${encodeURIComponent(q)}`);
  }
}
