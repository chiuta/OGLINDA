#!/usr/bin/env node
import { main } from '../src/cli.mjs';

main(process.argv.slice(2)).then(
  (code) => process.exit(code || 0),
  (e) => { console.error('oglinda: ' + (e && e.message ? e.message : e)); process.exit(2); },
);
