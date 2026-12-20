import {createRequire} from 'node:module';
import {dirname} from 'node:path';
import {cpSync} from 'node:fs';
const req=createRequire(import.meta.url);
const path=dirname(req.resolve('pdfjs-dist/package.json'));
cpSync('app','dist',{recursive:true});
for(const f of ['pdf.min.mjs','pdf.worker.min.mjs'])cpSync(path+'/legacy/build/'+f,'dist/'+f);
cpSync(path+'/LICENSE','dist/PDFJS-LICENSE.txt');
for(const dir of ['cmaps','standard_fonts'])cpSync(path+'/'+dir,'dist/'+dir,{recursive:true});
