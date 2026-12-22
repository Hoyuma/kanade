// Bottom staff line in diatonic pitch steps, C4 = 28.
// Clefs affect the mapping to staff positions, never the stored pitch.
export const baseLine=(m,bass=m?.clef)=>(m?.cLine?30-2*m.cLine:bass?18:30)+7*(m?.clefShift??0);
export const sameClef=(m,p)=>m?.staffKind===p?.staffKind&&m?.clef===p?.clef&&m?.cLine===p?.cLine&&(m?.clefShift??0)===(p?.clefShift??0);
export function writeClef(m,bass){
 if(m?.staffKind)return '<clef><sign>'+m.staffKind+'</sign><line>'+(m.staffKind==='TAB'?5:3)+'</line></clef>';
 const sign=m?.cLine?'C':bass?'F':'G',line=m?.cLine??(bass?4:2);
 return '<clef><sign>'+sign+'</sign><line>'+line+'</line>'+
   (m?.clefShift?'<clef-octave-change>'+m.clefShift+'</clef-octave-change>':'')+'</clef>';
}
export function setClef(m,code){
 if(code!=='percussion')delete m.staffLines;
 if(['percussion','TAB'].includes(code)){delete m.cLine;delete m.clefShift;m.clef=false;m.staffKind=code;m.routeEdited=true;return}
 if(!/^(C[34]|[FG](?:-?[12])?)$/.test(code))throw Error('音部記号を確認してください');
 delete m.staffKind;delete m.cLine;delete m.clefShift;m.clef=code[0]==='F';
 if(code[0]==='C')m.cLine=+code[1];
 else if(code.length>1)m.clefShift=Number(code.slice(1));
 m.routeEdited=true;
}
