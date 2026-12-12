#!/usr/bin/env node
'use strict';
// Compatibility launcher; uses the same current demo dataset.
const {spawnSync}=require('node:child_process');
const path=require('node:path');
if(process.argv.length>2){console.error('Seeder baru membuat empat akun demo khusus. Jalankan tanpa argumen; lihat PANDUAN_DEMO.md.');process.exit(1);}
const result=spawnSync(process.execPath,[path.join(__dirname,'js/scripts/seed-demo.js')],{stdio:'inherit',cwd:path.join(__dirname,'js')});
process.exitCode=result.status===null?1:result.status;
