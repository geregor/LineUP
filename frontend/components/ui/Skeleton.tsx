import type { CSSProperties } from 'react';
import styles from './Skeleton.module.scss';

interface SkProps {
  w?: string | number;
  h?: string | number;
  radius?: string | number;
  style?: CSSProperties;
}

export function Sk({ w = '100%', h = 14, radius = 6, style }: SkProps) {
  return (
    <div
      className={styles.skeleton}
      style={{ width: w, height: h, borderRadius: radius, ...style }}
    />
  );
}
