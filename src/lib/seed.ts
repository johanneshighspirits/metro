import dotenv from 'dotenv';
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

import { fetchAndStoreStaticData } from './fetchAndStoreStaticData';
import path from 'path';

fetchAndStoreStaticData().then(console.log).catch(console.error);
