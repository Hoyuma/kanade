import {createRequire} from 'node:module';
import {dirname} from 'node:path';
import {cpSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
export const output=process.env.KANADE_DIST||'dist';
const req=createRequire(import.meta.url);
const path=dirname(req.resolve('pdfjs-dist/package.json'));
cpSync('app',output,{recursive:true});
for(const f of ['pdf.min.mjs','pdf.worker.min.mjs'])cpSync(path+'/legacy/build/'+f,output+'/'+f);
cpSync(path+'/LICENSE',output+'/PDFJS-LICENSE.txt');
for(const dir of ['cmaps','standard_fonts'])cpSync(path+'/'+dir,output+'/'+dir,{recursive:true});

// The music engine has no build step of its own. Served from one flat folder,
// its files get a prefix and point at each other by it.
for(const file of readdirSync('engine').filter(f=>f.endsWith('.mjs')))
 writeFileSync(output+'/engine-'+file,readFileSync('engine/'+file,'utf8').replace(/from '\.\//g,"from './engine-"));

// PDF.js uses these local JS decoders even with WebAssembly disabled.
for(const codec of ['jbig2','openjpeg']){
 const name=codec+'_nowasm_fallback.js';
 cpSync(path+'/wasm/'+name,output+'/'+name);
 for(const prefix of ['LICENSE_','LICENSE_PDFJS_']){
   const license=prefix+codec.toUpperCase();
   cpSync(path+'/wasm/'+license,output+'/'+license+'.txt');
 }
}
import {runInNewContext} from 'node:vm';
// Keep the loopback servers' static-file allowlists unchanged.
export const html=readFileSync('app/index.html','utf8').replace('</head>',
  '<meta name="kanade-version" content="'+JSON.parse(readFileSync('package.json')).version+'"></head>');
const favicon=readFileSync('app/kanade-32.png').toString('base64');
writeFileSync(output+'/index.html',html.replace('</head>',
  `<link rel="icon" type="image/png" sizes="32x32" href="data:image/png;base64,${favicon}"></head>`));
// Share the agreed command names and shortcuts. Ship only data, never mock actions.
const catalog=runInNewContext(readFileSync('docs/design/02/commands.js','utf8')+'\nCOMMANDS');
writeFileSync(output+'/catalog.mjs','export default '+JSON.stringify(catalog,['name','glyph','key','en','stage','cat'])+';\n');
