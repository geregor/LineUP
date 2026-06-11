import Link from 'next/link';
import styles from './not-found.module.scss';

export default function NotFound() {
  return (
    <main className={styles.page}>
      <section className={styles.card} aria-labelledby="not-found-title">
        <div className={styles.brand}>
          <img className={styles.logo} src="/brand/logo-l.svg" alt="" />
          <span>LineUP</span>
        </div>

        <div className={styles.visual} aria-hidden="true">
          <span className={styles.code}>404</span>
          <div className={styles.timeline}>
            <span />
            <span />
            <span />
            <span />
          </div>
        </div>

        <h1 id="not-found-title" className={styles.title}>
          Страница не найдена
        </h1>
        <p className={styles.text}>
          Ссылка могла устареть, страница была перемещена или адрес введен с ошибкой.
          Вернитесь на главную страницу или войдите в аккаунт, чтобы продолжить работу с расписанием.
        </p>

        <div className={styles.actions}>
          <Link className={styles.primaryLink} href="/">
            На главную
          </Link>
          <Link className={styles.secondaryLink} href="/login">
            Войти в аккаунт
          </Link>
        </div>
      </section>
    </main>
  );
}
