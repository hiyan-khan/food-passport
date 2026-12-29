import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {assertAdminPreviewBuild} from './admin-preview-build-policy.mjs';
assertAdminPreviewBuild(process.env);
execFileSync(process.execPath,[fileURLToPath(new URL('./build-restricted.mjs',import.meta.url))],{
  stdio:'inherit',env:{...process.env,FOOD_PASSPORT_ADMIN_PREVIEW:'1',FOOD_PASSPORT_ACCOUNT_PILOT:'0'}
});
