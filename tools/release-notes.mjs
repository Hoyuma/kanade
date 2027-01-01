// The notes of one release: its own section of docs/WINDOWS.md, not the whole
// history. 奏 reads the notes of 30 releases each time it looks for an update.
// node tools/release-notes.mjs 0.42.2 notes.md   (a shell redirect could change the encoding)
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export function releaseNotes(text,version){
 if(!/^\d+\.\d+\.\d+$/.test(version))throw Error('版番号を確認してください');
 const part=text.replace(/\r\n/g,'\n').split(/^(?=## )/m).find(s=>/^## (\S+)/.exec(s)?.[1]===version);
 if(!part)throw Error('docs/WINDOWS.md に '+version+' の変更点がありません');
 return part.trim()+'\n\n---\n\nWindows x64 向けの試用版です。未署名のため、配布元を確認し、添付の SHA256 と照合してからセットアップしてください。初回の設定と、これまでの変更点は [WINDOWS.md](https://github.com/Hoyuma/kanade/blob/v'+version+'/docs/WINDOWS.md) にあります。\n';
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))
 await writeFile(process.argv[3],releaseNotes(await readFile(new URL('../docs/WINDOWS.md',import.meta.url),'utf8'),process.argv[2]??''));
