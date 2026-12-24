import './config/load-env';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { ResponseTransformInterceptor } from './common/interceptors/response-transform.interceptor';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);

  app.enableCors({
    origin: process.env.CORS_ORIGIN || '*',
    credentials: true,
    exposedHeaders: ['X-Idempotency-Replay'],
  });

  app.setGlobalPrefix('api/v1');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  app.useGlobalInterceptors(new ResponseTransformInterceptor(app.get(Reflector)));
  app.useGlobalFilters(new AllExceptionsFilter());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Cold-Chain Cargo Capacity & Emergency Re-allocation API')
    .setDescription(
      'RajTech Assignment — Real-time B2B cold-chain pallet slot allocation engine with atomic split-bookings, strict idempotency, deterministic AI-assisted rescue triage, and conflict-free dispatcher overrides.',
    )
    .setVersion('1.0.0')
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  const port = parseInt(process.env.PORT || '4000', 10);
  await app.listen(port, '0.0.0.0');

  const frontendUrl = (process.env.PUBLIC_FRONTEND_URL || 'http://localhost:3000').replace(/\/+$/, '');
  const backendUrl = (process.env.PUBLIC_BACKEND_URL || `http://localhost:${port}`).replace(/\/+$/, '');
  const wsUrl = `${backendUrl.replace(/^http/, 'ws')}/events`;

  const serviceRows: Array<[string, string]> = [
    ['Operations Dashboard (Frontend)', frontendUrl],
    ['Concurrency & Stress Proof Lab', `${frontendUrl}/simulator`],
    ['Backend REST API (/api/v1)', `${backendUrl}/api/v1`],
    ['Swagger / OpenAPI Docs', `${backendUrl}/api/docs`],
    ['Health Check', `${backendUrl}/api/v1/health`],
    ['Socket.IO Real-Time Stream', wsUrl],
  ];

  const divider = '='.repeat(76);
  const subDivider = `${' '.repeat(2)}${'-'.repeat(32)}  ${'-'.repeat(38)}`;
  const tableLines = serviceRows.map(([name, url]) => `  ${name.padEnd(32)}  ${url}`).join('\n');

  logger.log(
    [
      '',
      divider,
      '  Cold-Chain Cargo Capacity & Emergency Re-allocation Platform',
      divider,
      `  ${'Service'.padEnd(32)}  URL`,
      subDivider,
      tableLines,
      divider,
    ].join('\n'),
  );
}

bootstrap();
