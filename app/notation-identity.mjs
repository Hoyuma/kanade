import {detailKeys} from './expression.mjs';
import {marksOf} from './model.mjs';
import {diatonicSteps} from './score.mjs';

// Canonical notation without IDs, screen coordinates or local decisions.
export const symbols=n=>[n.r,n.d,n.tri||0,[...new Set(marksOf(n))].sort(),n.dyn,n.extraDynamics??[],n.finger,n.bow||'',!!n.tie,n.slur||'',n.slurNumber??1,n.wedge||'',n.grace||0,!!n.courtesy,n.tremolo||0,n.ratio,n.innerRatio,!!n.innerStart,!!n.innerStop,!!n.groupStart,!!n.groupStop,n.pair,!!n.slot,!!n.cue,n.words,n.lyric,n.head,!!n.parenthesized,!!n.arpeggio,n.string,n.fret,n.tempo,n.metric,n.motif,n.beatPattern,n.unit,!!n.dottedBeat,n.graceType??(n.grace?'eighth':null),!!n.longGrace,n.stem,n.tech,n.fermataShape,n.beam,n.technical,...detailKeys.map(k=>n[k]),...(n.chord??[]).filter(t=>t.tie).map(t=>[t.p,t.a]).sort()];
export const structure=m=>[m.meter,m.clef,m.cLine,m.clefShift,m.fifths??0,m.chromatic??0,m.diatonic??diatonicSteps(m.chromatic??0),m.pickup??null,m.rehearsal||'',!!m.repeatStart,m.repeatEnd||0,m.endingStart,m.endingStop,m.endingType??(m.endingStop!=null?(m.repeatEnd?'stop':'discontinue'):null),m.signs,m.jumpMode,m.barline,m.pattern,m.staffKind,m.atonal,m.format];
export const attributes=(m={})=>[...structure(m).slice(2),m.restSpan??0,m.endDynamics??[],m.breakBefore];
