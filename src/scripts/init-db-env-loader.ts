import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

import { build } from './init-db';

build().then(console.log).catch(console.error);
