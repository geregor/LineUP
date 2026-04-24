import styles from './AuthLeft.module.scss';

export function AuthLeft() {
  return (
    <div className={styles.panel}>
      <div className={styles.circle1} />
      <div className={styles.circle2} />
      <div className={styles.content}>
        <div className={styles.logo}>
          <span className={styles.logoLine}>Line</span>
          <span className={styles.logoUp}>UP</span>
        </div>
        <p className={styles.tagline}>Умный планировщик вашего времени</p>
        <Illustration />
        <div className={styles.chips}>
          <span className={styles.chip}>🗓 Умный календарь</span>
          <span className={styles.chip}>⚡ Анализ нагрузки</span>
          <span className={styles.chip}>✦ Рекомендации ИИ</span>
        </div>
      </div>
    </div>
  );
}

function Illustration() {
  const cellW = 50;
  const cellH = 30;
  const gap = 5;
  const cols = 7;
  const rows = 6;
  const w = cols * cellW + (cols - 1) * gap;
  const h = rows * cellH + (rows - 1) * gap;

  const blocks = [
    { c: 0, r: 0, span: 1, opacity: 0.75 },
    { c: 0, r: 2, span: 2, opacity: 0.35 },
    { c: 1, r: 1, span: 1, opacity: 0.55 },
    { c: 2, r: 0, span: 2, opacity: 0.85 },
    { c: 2, r: 3, span: 1, opacity: 0.35 },
    { c: 3, r: 1, span: 1, opacity: 0.6 },
    { c: 3, r: 3, span: 2, opacity: 0.45 },
    { c: 4, r: 0, span: 1, opacity: 0.55 },
    { c: 4, r: 2, span: 3, opacity: 0.85 },
    { c: 5, r: 1, span: 2, opacity: 0.4 },
    { c: 5, r: 4, span: 1, opacity: 0.55 },
    { c: 6, r: 0, span: 1, opacity: 0.35 },
    { c: 6, r: 2, span: 1, opacity: 0.7 },
    { c: 6, r: 4, span: 2, opacity: 0.55 },
  ];

  const dayLabels = ['П', 'В', 'С', 'Ч', 'П', 'С', 'В'];

  return (
    <div className={styles.illus} style={{ width: w }}>
      <div className={styles.illusDays} style={{ gap }}>
        {dayLabels.map((d, i) => (
          <div key={i} style={{ width: cellW }} className={styles.illusDay}>{d}</div>
        ))}
      </div>
      <div className={styles.illusGrid} style={{ width: w, height: h }}>
        {Array.from({ length: cols - 1 }).map((_, i) => (
          <div
            key={i}
            className={styles.illusVline}
            style={{ left: (i + 1) * cellW + i * gap + gap / 2 }}
          />
        ))}
        {blocks.map((b, i) => (
          <div
            key={i}
            className={styles.illusBlock}
            style={{
              left: b.c * (cellW + gap) + 2,
              top: b.r * (cellH + gap) + 2,
              width: cellW - 4,
              height: b.span * cellH + (b.span - 1) * gap - 4,
              opacity: b.opacity,
            }}
          />
        ))}
      </div>
    </div>
  );
}
