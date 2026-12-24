const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),tests=fs.readdirSync(path.join(root,'tests')).filter(name=>name.endsWith('.test.cjs')&&!/require\(['"]playwright['"]\)/.test(fs.readFileSync(path.join(root,'tests',name),'utf8'))).sort();
for(const test of tests){const result=spawnSync(process.execPath,[path.join('tests',test)],{cwd:root,stdio:'inherit'});if(result.error)throw result.error;if(result.status!==0)process.exit(result.status||1)}
process.stdout.write(`PASS ${tests.length} core test files\n`);
