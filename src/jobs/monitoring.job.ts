import cron from 'node-cron';
import { Repository } from '../services/repository.js';
import { MonitorService } from '../services/monitor.service.js';
export class MonitoringJob {
  private running = false;
  private task: ReturnType<typeof cron.schedule> | null = null;
  constructor(
    private repository: Repository,
    private monitor: MonitorService,
    private concurrency = 5,
  ) {}
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const due = this.repository.due(Date.now());
      let cursor = 0;
      await Promise.all(
        Array.from({ length: Math.min(this.concurrency, due.length) }, async () => {
          while (cursor < due.length) {
            const endpoint = due[cursor++];
            const current = this.repository.get(endpoint.id);
            if (!current?.enabled || current.nextCheckAt > Date.now()) continue;
            try {
              await this.monitor.check(endpoint.id);
            } catch (error) {
              console.error(`Check could not be stored for ${endpoint.id}:`, error);
            }
          }
        }),
      );
    } finally {
      this.running = false;
    }
  }
  start(): void {
    if (this.task) return;
    this.task = cron.schedule('* * * * * *', () => {
      void this.tick().catch((error) => console.error('Scheduler tick failed:', error));
    });
    void this.tick().catch((error) => console.error('Initial scheduler tick failed:', error));
  }
  stop(): void {
    void this.task?.stop();
    void this.task?.destroy();
    this.task = null;
  }
}
