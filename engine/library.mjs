// The instrument catalogue. Recordings come from two CC0 libraries, pinned to
// one commit each. Nothing here touches audio, so the UI and MCP can import it.
import {band,bandSources} from './band.mjs';
import {electronic} from './electro.mjs';
export const sources={
 vsco:{repo:'sgossner/VSCO-2-CE',commit:'440300901dfe9275fd84e0b7763af1f8443ae62e',license:'CC0-1.0'},
 vcsl:{repo:'sgossner/VCSL',commit:'c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e',license:'CC0-1.0'},
 ...bandSources
};
const V=p=>'vsco:'+p,C=p=>'vcsl:'+p;
const idio=p=>C('Idiophones/Struck Idiophones/'+p),drum=p=>C('Membranophones/Struck Membranophones/'+p);
const sax=n=>({sus:C('Aerophones/Reed Aerophones/'+n+'/Non-Vibrato'),vib:C('Aerophones/Reed Aerophones/'+n+'/Vibrato'),stac:C('Aerophones/Reed Aerophones/'+n+'/Staccato')});
const clarinet={sus:V('Woodwinds/Clarinet/susLong'),stac:V('Woodwinds/Clarinet/stac')};
// seat: [left -1 .. right 1, depth 0 front .. 1 back]. players: how many chairs
// play the line; solo recordings are stacked with different takes to make them.
// shift: made from the recordings of a relative. A pipe that is shorter or longer
// by so many semitones is played with the same fingering, so its tone is that of
// the relative's note `shift` lower, moved to the new pitch.
// arts: sus is the default. `short` marks one-shot groups that never loop.
export const instruments={
 vln1:{name:'第1ヴァイオリン',family:'弦',range:[55,103],seat:[-.62,.22],players:1,own:'section',gain:0,
   arts:{sus:V('Strings/Violin Section/susVib'),spic:V('Strings/Violin Section/Spic'),pizz:V('Strings/Violin Section/Pizz'),trem:V('Strings/Violin Section/Trem')}},
 vln2:{name:'第2ヴァイオリン',family:'弦',range:[55,98],seat:[-.3,.34],players:1,own:'section',gain:-1,borrow:1,
   arts:{sus:V('Strings/Violin Section/susVib'),spic:V('Strings/Violin Section/Spic'),pizz:V('Strings/Violin Section/Pizz'),trem:V('Strings/Violin Section/Trem')}},
 vla:{name:'ヴィオラ',family:'弦',range:[48,88],seat:[.22,.34],players:1,own:'section',gain:-1,
   arts:{sus:V('Strings/Viola Section/susvib'),spic:V('Strings/Viola Section/spic'),pizz:V('Strings/Viola Section/pizz'),trem:V('Strings/Viola Section/trem')}},
 vc:{name:'チェロ',family:'弦',range:[36,81],seat:[.5,.24],players:1,own:'section',gain:0,
   arts:{sus:V('Strings/Cello Section/susvib'),spic:V('Strings/Cello Section/spic'),pizz:V('Strings/Cello Section/pizzT'),trem:V('Strings/Cello Section/trem')}},
 cb:{name:'コントラバス',family:'弦',range:[24,67],seat:[.72,.42],players:3,gain:0,
   arts:{sus:V('Strings/Solo Contrabass/SusVib'),spic:V('Strings/Solo Contrabass/Spic'),pizz:V('Strings/Solo Contrabass/Pizz'),trem:V('Strings/Solo Contrabass/Trem'),nv:V('Strings/Solo Contrabass/SusNV')}},
 vnsolo:{name:'独奏ヴァイオリン',family:'弦',range:[55,100],seat:[-.18,.05],players:1,gain:0,solo:true,
   arts:{sus:V('Strings/Solo Violin/Arco Vib'),spic:V('Strings/Solo Violin/spic'),pizz:V('Strings/Solo Violin/Pizz'),trem:V('Strings/Solo Violin/Trem')}},
 harp:{name:'ハープ',family:'撥弦・鍵盤',range:[24,103],seat:[-.72,.5],players:1,gain:0,ring:true,arts:{sus:C('Chordophones/Composite Chordophones/Concert Harp')}},
 piano:{name:'グランドピアノ',family:'撥弦・鍵盤',range:[21,108],seat:[-.35,.3],players:1,gain:0,keys:true,arts:{sus:C('Chordophones/Zithers/Grand Piano, Kawai - Legacy/Sustains')}},
 pic:{name:'ピッコロ',family:'木管',range:[74,108],seat:[-.22,.5],players:1,gain:-4,arts:{sus:V('Woodwinds/Piccolo/Sus'),stac:V('Woodwinds/Piccolo/Stac')}},
 fl:{name:'フルート',family:'木管',range:[60,98],seat:[-.14,.5],players:2,gain:0,arts:{sus:V('Woodwinds/Flute/susvib'),nv:V('Woodwinds/Flute/susNV'),exp:V('Woodwinds/Flute/expvib'),stac:V('Woodwinds/Flute/stac')}},
 ob:{name:'オーボエ',family:'木管',range:[58,93],seat:[.1,.5],players:1,gain:0,arts:{sus:V('Woodwinds/Oboe/Vib'),stac:V('Woodwinds/Oboe/Stacc'),nv:V('Woodwinds/Oboe/Sus')}},
 cl:{name:'クラリネット',family:'木管',range:[50,94],seat:[-.12,.6],players:2,gain:0,arts:{sus:V('Woodwinds/Clarinet/susLong'),stac:V('Woodwinds/Clarinet/stac')}},
 ecl:{name:'E♭クラリネット',family:'木管',range:[55,96],seat:[-.3,.4],players:1,gain:-1,shift:5,arts:clarinet},
 acl:{name:'アルトクラリネット',family:'木管',range:[43,79],seat:[-.05,.55],players:1,gain:0,shift:-7,arts:clarinet},
 bcl:{name:'バスクラリネット',family:'木管',range:[34,74],seat:[.05,.6],players:1,gain:0,shift:-12,arts:clarinet},
 cbcl:{name:'コントラバスクラリネット',family:'木管',range:[22,60],seat:[.1,.65],players:1,gain:0,shift:-24,arts:clarinet},
 bn:{name:'ファゴット',family:'木管',range:[34,74],seat:[.14,.6],players:2,gain:0,arts:{sus:V('Woodwinds/Bassoon/vib'),stac:V('Woodwinds/Bassoon/stac'),nv:V('Woodwinds/Bassoon/sus')}},
 ssax:{name:'ソプラノサックス',family:'木管',range:[56,87],seat:[.24,.42],players:1,gain:0,arts:sax('Saxello')},
 asax:{name:'アルトサックス',family:'木管',range:[49,81],seat:[.3,.42],players:2,gain:0,shift:5,arts:sax('Tenor Saxophone')},
 tsax:{name:'テナーサックス',family:'木管',range:[44,76],seat:[.36,.5],players:1,gain:0,arts:sax('Tenor Saxophone')},
 bsax:{name:'バリトンサックス',family:'木管',range:[36,69],seat:[.42,.55],players:1,gain:0,shift:-7,arts:sax('Tenor Saxophone')},
 hn:{name:'ホルン',family:'金管',range:[34,77],seat:[-.42,.72],players:4,gain:0,arts:{sus:V('Brass/F Horn/sus'),stac:V('Brass/F Horn/stac'),mute:V('Brass/F Horn/mute')}},
 tp:{name:'トランペット',family:'金管',range:[52,86],seat:[.12,.78],players:3,gain:0,arts:{sus:V('Brass/Trumpet/sus'),stac:V('Brass/Trumpet/stac'),mute:V('Brass/Trumpet/straightM-sus'),vib:V('Brass/Trumpet/susvib'),harmon:V('Brass/Trumpet/harmonM-sus')}},
 tb:{name:'トロンボーン',family:'金管',range:[34,72],seat:[.42,.78],players:3,gain:0,arts:{sus:V('Brass/Tenor Trombone/sus'),vib:V('Brass/Tenor Trombone/vib'),stac:V('Brass/Tenor Trombone/stac')}},
 euph:{name:'ユーフォニアム',family:'金管',range:[34,74],seat:[.5,.66],players:1,gain:0,shift:12,arts:{sus:V('Brass/Tuba/sus'),stac:V('Brass/Tuba/stac')}},
 tu:{name:'チューバ',family:'金管',range:[26,60],seat:[.6,.78],players:1,gain:0,arts:{sus:V('Brass/Tuba/sus'),stac:V('Brass/Tuba/stac')}},
 timp:{name:'ティンパニ',family:'打楽器',range:[36,57],seat:[.02,.9],players:1,gain:0,hit:true,arts:{sus:drum('Timpani 1/Hit'),roll:drum('Timpani 1/Roll')},key:'timpani'},
 glock:{name:'グロッケンシュピール',family:'打楽器',range:[79,108],seat:[-.3,.85],players:1,gain:-8,hit:true,arts:{sus:idio('Glockenspiel')}},
 bells:{name:'チューブラーベル',family:'打楽器',range:[58,79],seat:[-.2,.92],players:1,gain:-4,hit:true,arts:{sus:idio('Tubular Bells 1')}},
 vib:{name:'ヴィブラフォン',family:'打楽器',range:[53,89],seat:[-.28,.8],players:1,gain:-4,hit:true,arts:{sus:idio('Vibraphone/Soft Mallets'),bow:idio('Vibraphone/Bowed')}},
 // Unpitched: each name is a stroke, chosen by file pattern and ordered soft to loud.
 perc:{name:'打楽器群',family:'打楽器',range:[0,127],seat:[.18,.92],players:1,gain:0,hit:true,strokes:{
   bd:[drum('Bass Drum 2'),/hit_/],bdroll:[drum('Bass Drum 2'),/cresc/],crash:[idio('Clash Cymbals 1'),/_(pp|mp|mf|f|ff)\d/],
   swell:[idio('Suspended Cymbal 1'),/cresc/],sus:[idio('Suspended Cymbal 1'),/hit/],gong:[idio('Gong 1'),/gong_(p|mf|f|fff)\./],
   sd:[drum('Legacy Snares/drum1'),/snare1_(p+|m[pf]|f+)_?(rr)?\d*\./],tom:[drum('Tom 1/Mallet'),/HitM/],tomstick:[drum('Tom 1/Stick'),/HitS/],
   anvil:[idio('Brake Drum'),/BrakeDrum1_Hammer/],tri:[idio('Triangles/Legacy/1'),/hit_(pp|mp|mf)\./],tree:[idio('Mark Trees/Legacy'),/Asc|asc/]
 }},
 // Made here, not recorded.
 choir:{name:'合唱（合成）',family:'自作の音',range:[40,84],seat:[-.16,.97],players:1,gain:0,synth:'choir'},
 pad:{name:'空気のパッド',family:'自作の音',range:[24,96],seat:[-.02,.66],players:1,gain:0,synth:'pad'},
 pulse:{name:'脈打つ低音シンセ',family:'自作の音',range:[24,72],seat:[0,.1],players:1,gain:0,synth:'pulse'},
 braam:{name:'ブラーム',family:'自作の音',range:[24,60],seat:[0,.4],players:1,gain:0,synth:'braam'},
 boom:{name:'サブブーム',family:'自作の音',range:[20,50],seat:[0,.2],players:1,gain:0,synth:'boom'},
 riser:{name:'ライザー',family:'自作の音',range:[24,96],seat:[0,.3],players:1,gain:0,synth:'riser'},
 ...electronic,...band
};
/** The ways of playing an instrument has, as the score names them. */
export const artsOf=def=>def.patch?Object.keys(def.styles??{sus:{}}):def.arts?[...Object.keys(def.arts),...(def.hit||def.ring||def.keys||def.arts.leg?[]:['leg'])]:['sus'];
// ---- Sounds that were sent in. They join the catalogue under names with u_.
export function register(list){
 for(const k of Object.keys(instruments))if(k.startsWith('u_'))delete instruments[k];
 for(const d of list)instruments[d.id]=d;
}
const built=()=>Object.entries(instruments).filter(([k])=>!k.startsWith('u_'));
/** Every group of takes the catalogue plays from, by the name the index uses. */
export const needed=()=>[...new Set(built().flatMap(([id,i])=>[...Object.values(i.arts??{}),...i.release?[i.release]:[],...Object.entries(i.strokes??{}).filter(([,v])=>Array.isArray(v)).map(([k])=>id+'/'+k)]))];
/** The folders one of those groups is made from. */
export function foldersFor(key){
 const stroke=built().flatMap(([id,i])=>Object.entries(i.strokes??{}).filter(([k,v])=>Array.isArray(v)&&id+'/'+k===key).map(([,v])=>v))[0];
 return stroke?stroke[2]?stroke[2].map(m=>stroke[0]+'/'+m[0]):[stroke[0]]:[key];
}
// Only the strokes in use are fetched from folders that hold many others.
export const folders=new Map();
for(const [,i] of built()){
 for(const f of [...Object.values(i.arts??{}),...i.release?[i.release]:[]])folders.set(f,null);
 for(const v of Object.values(i.strokes??{}))if(Array.isArray(v))for(const f of v[2]?v[2].map(m=>v[0]+'/'+m[0]):[v[0]])folders.set(f,[...folders.get(f)??[],v[1]]);
}
