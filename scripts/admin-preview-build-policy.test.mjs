import test from 'node:test';
import assert from 'node:assert/strict';
import {assertAdminPreviewBuild,ADMIN_BRANCH} from './admin-preview-build-policy.mjs';
test('dedicated build accepts only the authorized branch and project',()=>{
 const valid={CF_PAGES:'1',CF_PAGES_BRANCH:ADMIN_BRANCH,CF_PAGES_URL:'https://abc123.culipassia-admin-preview.pages.dev'};
 assert.doesNotThrow(()=>assertAdminPreviewBuild(valid));
 assert.doesNotThrow(()=>assertAdminPreviewBuild({...valid,CF_PAGES_URL:'https://culipassia-admin-preview.pages.dev'}));
 for(const branch of [undefined,'main','development/unified-account-api','development/admin-console-v10'])
   assert.throws(()=>assertAdminPreviewBuild({...valid,CF_PAGES_BRANCH:branch}));
 for(const url of [undefined,'https://culipassia.com','https://food-passport-preview.pages.dev',
   'https://culipassia-admin-preview.pages.dev.evil.example','http://culipassia-admin-preview.pages.dev'])
   assert.throws(()=>assertAdminPreviewBuild({...valid,CF_PAGES_URL:url}));
});
