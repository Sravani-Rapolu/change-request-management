import { cpSync, existsSync } from 'node:fs';

const standaloneDir = '.next/standalone';

if (existsSync(standaloneDir)) {
  if (existsSync('public')) {
    cpSync('public', `${standaloneDir}/public`, { recursive: true });
    console.log('Copied public/ -> .next/standalone/public/');
  }
  if (existsSync('.next/static')) {
    cpSync('.next/static', `${standaloneDir}/.next/static`, { recursive: true });
    console.log('Copied .next/static/ -> .next/standalone/.next/static/');
  }
} else {
  console.log('No standalone output found; skipping static copy.');
}
