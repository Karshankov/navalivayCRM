import 'dotenv/config';

import {
  assertStaffSecurityConfig,
} from './utils/staff-security-config.js';
import {
  assertEnvironmentIsolation,
} from './utils/env-config.js';

assertStaffSecurityConfig();
assertEnvironmentIsolation();

await import('./server-main.js');
