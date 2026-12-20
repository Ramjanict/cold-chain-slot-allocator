import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Server, Socket } from 'socket.io';
import Redis from 'ioredis';

export const EVENTS_CHANNEL = 'coldchain:events';

@WebSocketGateway({
  cors: { origin: '*' },
  namespace: '/events',
})
export class NotificationsGateway
  implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, OnModuleDestroy
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(NotificationsGateway.name);
  private subscriber: Redis | null = null;

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit(): Promise<void> {
    const host = this.configService.get<string>('redis.host') ?? 'localhost';
    const port = this.configService.get<number>('redis.port') ?? 6379;
    const password = this.configService.get<string>('redis.password');

    try {
      this.subscriber = new Redis({
        host,
        port,
        password: password || undefined,
        maxRetriesPerRequest: 2,
        lazyConnect: true,
        retryStrategy: (times) => (times > 5 ? 5000 : Math.min(times * 300, 2000)),
      });

      this.subscriber.on('error', (err) => {
        this.logger.warn(`Redis subscriber warning: ${err.message}`);
      });

      await this.subscriber.connect();
      await this.subscriber.subscribe(EVENTS_CHANNEL);

      this.subscriber.on('message', (channel, message) => {
        if (channel !== EVENTS_CHANNEL) return;
        try {
          const parsed = JSON.parse(message) as {
            eventType: string;
            payload: Record<string, unknown>;
            publishedAt: string;
          };
          this.server?.emit(parsed.eventType, parsed);
          this.server?.emit('coldchain.event', parsed);
        } catch (err) {
          this.logger.warn(`Failed to parse Redis pubsub message: ${err}`);
        }
      });

      this.logger.log(`Subscribed to Redis channel '${EVENTS_CHANNEL}' for Socket.IO broadcast`);
    } catch (err) {
      this.logger.warn(
        `Could not connect Redis subscriber on startup (Socket.IO still active): ${err}`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.subscriber) {
      await this.subscriber.quit().catch(() => undefined);
    }
  }

  handleConnection(client: Socket): void {
    this.logger.log(`Operations console client connected: ${client.id}`);
    client.emit('connected', {
      message: 'Connected to Cold-Chain Real-Time Operations Stream',
      timestamp: new Date().toISOString(),
    });
  }

  handleDisconnect(client: Socket): void {
    this.logger.log(`Operations console client disconnected: ${client.id}`);
  }
}
