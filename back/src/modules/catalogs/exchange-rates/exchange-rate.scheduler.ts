import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { ExchangeRateSyncService } from './exchange-rate-sync.service';
import { caracas } from './exchange-rate.types';

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

@Injectable()
export class ExchangeRateScheduler implements OnModuleInit {
  readonly schedule: {
    days: string[];
    times: string[];
    timeZone: string;
    enabled: boolean;
  };

  constructor(
    config: ConfigService,
    private readonly registry: SchedulerRegistry,
    private readonly sync: ExchangeRateSyncService,
  ) {
    const days = [
      ...new Set(
        config
          .get<string>('EXCHANGE_RATES_DAYS', 'Mon,Tue,Wed,Thu,Fri')
          .split(',')
          .map((day) => day.trim()),
      ),
    ];
    const times = [
      ...new Set(
        config
          .get<string>('EXCHANGE_RATES_TIMES', '14:30,16:30,18:30,20:30')
          .split(',')
          .map((time) => time.trim()),
      ),
    ];
    const timeZone = config.get<string>('EXCHANGE_RATES_TIME_ZONE', caracas);
    const enabled =
      config.get<string>('EXCHANGE_RATES_SCHEDULER_ENABLED', 'true') === 'true';
    if (
      days.some((day) => !weekdays.includes(day)) ||
      times.some((time) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    ) {
      throw new Error('Horario de tasas de cambio inválido');
    }
    this.schedule = { days, times, timeZone, enabled };
  }

  onModuleInit() {
    const { days, times, timeZone, enabled } = this.schedule;
    const localDate = new Intl.DateTimeFormat('sv-SE', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    if (!enabled) return;
    const cronDays = days.map((day) => weekdays.indexOf(day)).join(',');
    for (const time of times) {
      const [hour, minute] = time.split(':');
      const name = 'exchange-rates-' + time;
      const sync = this.sync;
      const job = CronJob.from({
        name,
        cronTime: ['0', minute, hour, '*', '*', cronDays].join(' '),
        timeZone,
        waitForCompletion: true,
        runOnInit: false,
        onTick: async function () {
          const date = localDate.format(this.lastDate() ?? new Date());
          await sync.run({ slot: date + 'T' + time + '[' + timeZone + ']' });
        },
      });
      this.registry.addCronJob(name, job);
      job.start();
    }
  }
}
