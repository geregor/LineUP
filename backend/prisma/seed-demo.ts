import { PrismaClient, TaskStatus, TimeBlockType } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

const DEMO_EMAIL = 'demo@lineup.local';
const DEMO_PASSWORD = 'DemoPass123!';
const TZ = 'Europe/Moscow';

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function at(day: Date, hour: number, minute = 0): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute, 0, 0);
}

function dateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function main() {
  const demoStart = startOfToday();
  const day1 = demoStart;
  const day2 = addDays(demoStart, 1);
  const day3 = addDays(demoStart, 2);
  const sleepAnchor = addDays(demoStart, -1);

  await prisma.user.deleteMany({ where: { email: DEMO_EMAIL } });

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  const user = await prisma.user.create({
    data: {
      email: DEMO_EMAIL,
      passwordHash,
      isVerified: true,
      name: 'Демо пользователь',
      timezone: TZ,
      preferredDayStart: at(day1, 8),
      preferredDayEnd: at(day1, 23),
      notificationsEnabled: false,
    },
  });

  const [diplomaTag, urgentTag, focusTag] = await Promise.all([
    prisma.tag.create({ data: { userId: user.id, name: 'Диплом', color: '#111111' } }),
    prisma.tag.create({ data: { userId: user.id, name: 'Срочно', color: '#E53E3E' } }),
    prisma.tag.create({ data: { userId: user.id, name: 'Фокус', color: '#5B6CF9' } }),
  ]);

  await prisma.timeBlock.createMany({
    data: [
      {
        userId: user.id,
        title: 'Сон',
        description: 'Ежедневный фиксированный блок восстановления.',
        type: TimeBlockType.sleep,
        color: '#50ABF2',
        startTime: at(sleepAnchor, 23),
        endTime: at(day1, 8),
        repeatRule: 'FREQ=DAILY',
        isFixed: true,
        isActive: true,
      },
      {
        userId: user.id,
        title: 'Работа',
        description: 'Рабочее время по будням. Задачи LineUP не должны попадать сюда.',
        type: TimeBlockType.work,
        color: '#CFF7C8',
        startTime: at(day1, 9),
        endTime: at(day1, 18),
        repeatRule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
        isFixed: true,
        isActive: true,
      },
      {
        userId: user.id,
        title: 'Личное продуктивное окно',
        description: 'Доступное окно для задач после работы. В аналитике не считается занятостью.',
        type: TimeBlockType.personal,
        color: '#F8E7B1',
        startTime: at(day1, 18),
        endTime: at(day1, 23),
        repeatRule: 'FREQ=DAILY',
        isFixed: false,
        isActive: true,
      },
    ],
  });

  const tasks = await Promise.all([
    prisma.task.create({
      data: {
        userId: user.id,
        title: 'Согласовать тему диплома',
        description: 'Ранняя задача с высоким приоритетом. Должна встать первой в доступное окно.',
        deadline: at(day1, 21),
        preferredStart: at(day1, 18),
        durationMin: 60,
        priority: 5,
        complexity: 2,
        status: TaskStatus.pending,
        isSplitAllowed: false,
      },
    }),
    prisma.task.create({
      data: {
        userId: user.id,
        title: 'Задача-конфликт: большой отчёт',
        description: 'Длинная задача с ранним дедлайном. Её нельзя целиком встроить до дедлайна после первой задачи.',
        deadline: at(day1, 22),
        preferredStart: at(day1, 18),
        durationMin: 270,
        priority: 3,
        complexity: 5,
        status: TaskStatus.pending,
        isSplitAllowed: true,
      },
    }),
    prisma.task.create({
      data: {
        userId: user.id,
        title: 'Подготовить слайды защиты',
        description: 'Нормально планируется после высокоприоритетной задачи.',
        deadline: at(day1, 22, 30),
        preferredStart: at(day1, 19),
        durationMin: 120,
        priority: 4,
        complexity: 3,
        status: TaskStatus.pending,
        isSplitAllowed: true,
      },
    }),
    prisma.task.create({
      data: {
        userId: user.id,
        title: 'Собрать список вопросов комиссии',
        description: 'Короткая задача, которая должна занять оставшееся окно первого дня.',
        deadline: at(day2, 12),
        preferredStart: at(day1, 21),
        durationMin: 60,
        priority: 3,
        complexity: 2,
        status: TaskStatus.pending,
        isSplitAllowed: false,
      },
    }),
    prisma.task.create({
      data: {
        userId: user.id,
        title: 'Проверить аналитику после планирования',
        description: 'Задача для демонстрации изменения аналитики после compress schedule.',
        deadline: at(day2, 23),
        preferredStart: at(day2, 18),
        durationMin: 180,
        priority: 4,
        complexity: 3,
        status: TaskStatus.pending,
        isSplitAllowed: true,
      },
    }),
    prisma.task.create({
      data: {
        userId: user.id,
        title: 'Настроить синхронизацию Google Calendar',
        description: 'Задача для финального шага демо-сценария с экспортом расписания.',
        deadline: at(day3, 22),
        preferredStart: at(day3, 18),
        durationMin: 90,
        priority: 2,
        complexity: 2,
        status: TaskStatus.pending,
        isSplitAllowed: false,
      },
    }),
  ]);

  await prisma.taskTag.createMany({
    data: [
      { taskId: tasks[0].id, tagId: urgentTag.id },
      { taskId: tasks[0].id, tagId: diplomaTag.id },
      { taskId: tasks[1].id, tagId: diplomaTag.id },
      { taskId: tasks[1].id, tagId: focusTag.id },
      { taskId: tasks[2].id, tagId: diplomaTag.id },
      { taskId: tasks[3].id, tagId: focusTag.id },
      { taskId: tasks[4].id, tagId: diplomaTag.id },
      { taskId: tasks[5].id, tagId: focusTag.id },
    ],
  });

  await prisma.scheduleSnapshot.create({
    data: {
      userId: user.id,
      createdByAction: 'demo_initial_empty_plan',
    },
  });

  console.log('LineUP demo data created.');
  console.log(`User: ${DEMO_EMAIL}`);
  console.log(`Password: ${DEMO_PASSWORD}`);
  console.log(`Demo range: ${dateKey(day1)} - ${dateKey(addDays(day1, 6))}`);
  console.log('Expected: run Compress schedule in Planner; one task should remain unplaced: "Задача-конфликт: большой отчёт".');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
