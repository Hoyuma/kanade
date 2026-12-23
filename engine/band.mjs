// A recorded band. The guitars and the bass were recorded from their pickups,
// so the amplifier is ours. All four libraries are CC0 and pinned to a commit.
export const bandSources={
 fsbs:{repo:'freepats/electric-guitar-FSBS-direct',commit:'4c1d54601836c3e1a262b0bb0f3dea0c0a881ad3',license:'CC0-1.0'},
 emily:{repo:'sfzinstruments/karoryfer.emilyguitar',commit:'b4920dc662fd9cad6dcaccdeecffdd91c8725d8c',license:'CC0-1.0'},
 growly:{repo:'sfzinstruments/karoryfer.growlybass',commit:'4f483268fc66b5a6d5781d421c0d11b8d08d3fc6',license:'CC0-1.0'},
 rusty:{repo:'sfzinstruments/karoryfer.big-rusty-drums',commit:'f07ce00df34a46b6b08375be56fe116cf15782bc',license:'CC0-1.0'}
};
const E='エレキ・ギター',D='ドラムセット・電子ドラム',fsbs='fsbs:samples/bridge',emily='emily:notes',off='emily:release';
export const tunings={guitar:[40,45,50,55,59,64],drop:[38,45,50,55,59,64],bass:[28,33,38,43]};
const guitar=(name,amp,file,more)=>({name,family:E,range:[40,86],seat:[-.35,.08],players:1,gain:0,wet:.5,pluck:true,ring:true,frets:'guitar',amp,arts:{sus:file,mute:file,leg:file,bend:file,vib:file},release:off,...more});
const S='rusty:Samples/',hit=(dir,mics)=>[S+dir,/\.flac$/i,mics];
// Each stroke mixes a close and an overhead microphone, as the engineer would.
export const band={
 rgc:guitar('エレキギター・録音（クリーン）','clean',fsbs,{seat:[-.4,.1]}),
 rgk:guitar('エレキギター・録音（クランチ）','crunch',emily,{seat:[.4,.1]}),
 rgd:guitar('エレキギター・録音（ひずみ）','drive',emily,{range:[38,86],frets:'drop',players:2,seat:[0,.08],wide:.8,wet:.3}),
 rgl:guitar('エレキギター・録音（リード）','lead',fsbs,{range:[40,88],seat:[.08,.05],wet:.7}),
 rbass:{name:'エレキベース・録音',family:E,range:[28,67],seat:[.03,.05],players:1,gain:0,wet:.1,pluck:true,ring:true,frets:'bass',amp:'bass',arts:{sus:'growly:sustain',stac:'growly:staccato',leg:'growly:sustain',mute:'growly:sustain'},release:'growly:release'},
 rkit:{name:'ドラム・録音',family:D,range:[0,127],seat:[0,.1],players:1,gain:0,hit:true,wet:.35,mics:true,strokes:{
   kick:hit('kick_24/kick',[['kick',1],['oh',.5]]),snare:hit('snare_14/center',[['top',1],['oh',.8],['btm',.3]]),rim:hit('snare_14/rimshot',[['top',1],['oh',.8]]),cross:hit('snare_14/sidestick',[['top',1],['oh',.7]]),ghost:hit('snare_14/edge',[['top',1],['oh',.6]]),
   hat:hit('hihat_14/tc',[['cl',.8],['oh',.7]]),half:hit('hihat_14/ho',[['cl',.8],['oh',.7]]),open:hit('hihat_14/open',[['cl',.7],['oh',.8]]),foot:hit('hihat_14/chik',[['cl',1],['oh',.5]]),
   ride:hit('ride_22/rd',[['cl',.5],['oh',1]]),bellr:hit('ride_22/bl',[['cl',.5],['oh',1]]),crash:hit('crash_17/cr',[['cl',.4],['oh',1]]),china:hit('china_18/cn',[['cl',.4],['oh',1]]),sizzle:hit('crash_sizzle_17/cr',[['cl',.4],['oh',1]]),
   high:hit('tom_14/center',[['cl',1],['oh',.6]]),mid:hit('tom_15/center',[['cl',1],['oh',.6]]),low:hit('tom_18/center',[['cl',1],['oh',.6]]),floor:hit('tom_22/center',[['cl',1],['oh',.6]])}}
};
