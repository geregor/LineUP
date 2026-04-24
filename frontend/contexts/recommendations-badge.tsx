'use client';

import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useApiFactory } from '@/hooks/use-api-factory';

type RecommendationsBadgeContextValue = {
  count: number;
  refresh: () => void;
};

const RecommendationsBadgeContext = createContext<RecommendationsBadgeContextValue>({ count: 0, refresh: () => {} });

export function RecommendationsBadgeProvider({ children }: PropsWithChildren) {
  const api = useApiFactory();
  const [count, setCount] = useState(0);
  const mountedRef = useRef(true);

  const refresh = useCallback(() => {
    api.recommendationsApi.count().then((res) => {
      if (mountedRef.current) setCount(res.count);
    }).catch(() => {});
  }, [api]);

  useEffect(() => {
    mountedRef.current = true;
    refresh();
    return () => { mountedRef.current = false; };
  }, [refresh]);

  return (
    <RecommendationsBadgeContext.Provider value={{ count, refresh }}>
      {children}
    </RecommendationsBadgeContext.Provider>
  );
}

export function useRecommendationsBadge() {
  return useContext(RecommendationsBadgeContext);
}
