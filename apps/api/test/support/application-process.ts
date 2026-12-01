import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../src/app.module';

async function run() {
 const app=await NestFactory.create(AppModule,{logger:false});
 app.enableShutdownHooks(['SIGINT','SIGTERM']);
 await app.listen(0,'127.0.0.1');
 process.send?.({url:await app.getUrl()});
}
void run().catch(()=>process.exit(1));
