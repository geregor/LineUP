import { Controller, Get } from '@nestjs/common';

@Controller()
export class AppController {
  @Get()
  root() {
    return {
      service: 'LineUP API',
      status: 'ok',
      docs: '/api/v1/docs',
      apiPrefix: '/api/v1',
    };
  }

  @Get('health')
  health() {
    return { status: 'ok' };
  }
}
