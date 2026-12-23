import 'dotenv/config';
import { deactivateEmergencyLockdown, isEmergencyLockdownActive } from '../utils/emergency-lockdown.js';

if (!isEmergencyLockdownActive({ bypassCache: true })) {
  console.log('[emergency-unlock] Аварийная блокировка уже выключена.');
  process.exit(0);
}

const result = deactivateEmergencyLockdown({ id: 'cli', username: 'ssh-admin' });
console.log('[emergency-unlock] Аварийная блокировка снята вручную через CLI.', result.meta);
process.exit(0);
