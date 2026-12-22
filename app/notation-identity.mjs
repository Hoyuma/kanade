import {techniqueKeys} from './techniques.mjs';
import {detailKeys} from './expression.mjs';
import {marksOf} from './model.mjs';
import {diatonicSteps} from './score.mjs';

// Canonical notation without IDs, screen coordinates or local decisions.
export const symbols=n=>[n.r,n.d,n.tri||0,[...new Set(marksOf(n))].sort(),n.dyn,n.extraDynamics??[],n.finger,n.bow||'',!!n.tie,n.slur||'',n.slurNumber??1,n.moreSlurs,n.wedge||'',n.wedgePhase,n.grace||0,[n.inline?.clef,n.inline?.fifths,n.inline?.meter],n.graces?.map(g=>[g.p,g.a,g.type,g.long,g.after]),!!n.courtesy,n.tremolo||0,n.roll,n.ratio,n.innerRatio,n.tupletLayers,n.tupletStyles,!!n.innerStart,!!n.innerStop,!!n.groupStart,!!n.groupStop,n.pair,!!n.slot,!!n.cue,n.words,n.lyric,n.head,!!n.parenthesized,!!n.arpeggio,n.string,n.fret,n.drum,(n.chord??[]).filter(t=>t.drum!=null).map(t=>[t.p,t.drum]).sort(),(n.chord??[]).filter(t=>t.string||t.fret!=null).map(t=>[t.p,t.a,t.string,t.fret]).sort(),n.tempo,n.metric,n.motif,n.beatPattern,n.unit,!!n.dottedBeat,n.graceType??(n.grace?'eighth':null),!!n.longGrace,n.stem,n.tech,...techniqueKeys.map(k=>n[k]),n.fermataShape,n.beam,n.technical,...detailKeys.map(k=>n[k]),...(n.chord??[]).filter(t=>t.tie).map(t=>[t.p,t.a]).sort()];
export const structure=m=>[m.meter,m.clef,m.cLine,m.clefShift,m.fifths??0,m.chromatic??0,m.diatonic??diatonicSteps(m.chromatic??0),m.pickup??null,m.rehearsal||'',!!m.repeatStart,m.repeatEnd||0,m.endingStart,m.endingStop,m.endingType??(m.endingStop!=null?(m.repeatEnd?'stop':'discontinue'):null),m.signs,m.jumpMode,m.barline,m.pattern,m.staffKind,m.staffLines,m.tuning,m.atonal,m.format,...(m.timeSymbol?[m.timeSymbol]:[]),...(m.free?['senza-misura']:[])];
export const attributes=(m={})=>[...structure(m).slice(2),m.restSpan??0,m.endDynamics??[],m.breakBefore];
