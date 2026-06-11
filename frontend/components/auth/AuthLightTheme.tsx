'use client';

import { PropsWithChildren, useLayoutEffect } from 'react';

export function AuthLightTheme({ children }: PropsWithChildren) {
  useLayoutEffect(() => {
    document.documentElement.removeAttribute('data-theme');
  }, []);

  return children;
}
