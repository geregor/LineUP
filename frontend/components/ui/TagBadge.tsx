import styles from './TagBadge.module.scss';

interface Props {
  name: string;
  color: string;
}

export function TagBadge({ name, color }: Props) {
  return (
    <span
      className={styles.tag}
      style={{
        background: color + '22',
        color,
        border: `1px solid ${color}44`,
      }}
    >
      {name}
    </span>
  );
}
