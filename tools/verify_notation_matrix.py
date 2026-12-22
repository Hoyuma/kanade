"""T14 synthetic PDF -> installed Yui OMR -> Kanade -> Studio -> Kanade.

Run from the Kanade tree with Python + Playwright, passing the installed
Yui interpreter and an existing local scratch directory outside any repo.
No model calls. All input is generated here. Results are local only.
summary.json counts notes (including chord members, grace notes and rests)
and symbols separately. 'printed' compares the Studio print model before
OMR with the source. Some XML differences (an implicit key with no signs,
bar-end vs next-bar starts, etc.) need visual interpretation. Do not use
these structural counts as a rate of visible glyph recognition.
Each details.json preserves the ordinal reference and candidate values.
Comparison status and Yui holds are independent of exact XML agreement.
confirmation.json gives the denominator of actual, unheld edition bars.
The separate positive and negative controls never contribute to it.
An empty denominator or an unflagged difference fails the verification.
Transposed-pitch events compare pitch + timing, excluding cues, unpitched
notes and rests. This is not an audio rendering of octave lines or playback.
"""
from collections import Counter, defaultdict
from contextlib import contextmanager
from fractions import Fraction
import argparse
import functools
import hashlib
import http.server
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
import time
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
FLAGS = getattr(subprocess, "CREATE_NO_WINDOW", 0)
TYPES = {12: "16th", 16: "eighth", 24: "eighth", 48: "quarter",
         72: "quarter", 96: "half", 144: "half", 192: "whole"}


def note(p, d=48, marks="", more="", voice=1, staff="", chord=False, alt=0, grace=False, tie=""):
    head = '<chord/>' if chord else ''
    head += '<grace slash="yes"/>' if grace else ''
    alter = f'<alter>{alt}</alter>' if alt else ''
    pitch = (f'<pitch><step>{p[0]}</step>{alter}<octave>{p[1]}</octave></pitch>' if p else '<rest/>')
    duration = '' if grace else f'<duration>{d}</duration>'
    dot = '<dot/>' if d in (72, 144) else ''
    if tie:
        duration += f'<tie type="{tie}"/>'
        marks += f'<tied type="{tie}"/>'
    notation = f'<notations>{marks}</notations>' if marks else ''
    loc = f'<staff>{staff}</staff>' if staff else ''
    return (f'<note>{head}{pitch}{duration}<voice>{voice}</voice><type>{TYPES[d]}</type>'
            f'{dot}{more}{loc}{notation}</note>')


def line(pitches):
    return ''.join(note(p) for p in pitches.split())


def attr(clef='G', fifths=0, symbol='', extra='', beats=4):
    if len(clef) == 1:
        clef = f'<clef><sign>{clef}</sign><line>'+{'G':'2','F':'4','C':'3'}[clef]+'</line></clef>'
    sym = f' symbol="{symbol}"' if symbol else ''
    return (f'<attributes><divisions>48</divisions><key><fifths>{fifths}</fifths></key>'
            f'<time{sym}><beats>{beats}</beats><beat-type>4</beat-type></time>{clef}{extra}</attributes>')


def direction(content, sound=""):
    return f'<direction><direction-type>{content}</direction-type>{sound}</direction>'


def score(name, bars):
    measures = ''.join(f'<measure number="{i}">{m}</measure>' for i, m in enumerate(bars, 1))
    return ('<?xml version="1.0" encoding="UTF-8"?>'
            '<score-partwise version="4.0"><part-list><score-part id="P1">'
            f'<part-name>{name}</part-name></score-part></part-list>'
            f'<part id="P1">{measures}</part></score-partwise>')


def fixtures():
    # Different phrase contours; measure numbers are ordinal, not labels.
    trip = ('<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes>'
            '<normal-type>eighth</normal-type></time-modification>')
    group = ''.join(note(p, 16, mark, trip+f'<beam number="1">{b}</beam>')
                    for p, mark, b in zip(['G4','A4','B4'],
                    ['<tuplet type="start" bracket="yes"/>','','<tuplet type="stop"/>'],
                    ['begin','continue','end']))
    beam = ''.join(note(p, 24, more=f'<beam number="1">{b}</beam>')
                   for p, b in zip(['F4','A4','C5','A4'], ['begin','continue','continue','end']))
    rhythm = score('Violin', [
        attr()+line('G4 B4 A4 F4'),
        note('A4',72)+note('B4',24)+note('',48)+note('C5'),
        group+line('D5 G4 B4'),
        beam+note('G4',96,'<ornaments><tremolo type="single">2</tremolo></ornaments>'),
        note('D5',96,tie='start')+note('D5',48,tie='stop')+note('A4'),
        note('E4',48,'<slur type="start" number="1"/>')+line('G4 D5')+note('A4',48,'<slur type="stop" number="1"/>'),
        note('F4',96,alt=1,more='<accidental>sharp</accidental>')+note('A4',96),
        note('G4',144)+note('')])
    yield 'rhythm', rhythm, 0
    yield 'rhythm-scan', rhythm, 3.5
    yield 'expression', score('Flute',[
        attr(symbol='common')+direction('<metronome><beat-unit>quarter</beat-unit><per-minute>108</per-minute></metronome>',
                                       '<sound tempo="108"/>')+direction('<dynamics><p/></dynamics>')+line('E4 G4 B4 A4'),
        direction('<wedge type="crescendo"/>')+line('A4 B4 C5 D5'),
        direction('<wedge type="stop"/>')+direction('<dynamics><f/></dynamics>')+line('E5 C5 B4 A4'),
        note('G4',marks='<articulations><staccato/></articulations>')+note('B4',marks='<articulations><accent/></articulations>')+note('D5',96,'<fermata/>'),
        note('C5',24,grace=True)+note('B4',96,'<ornaments><trill-mark/></ornaments>')+line('G4 A4'),
        direction('<words>dolce</words>')+note('E4',96)+line('F4 G4'),
        direction('<rehearsal>B</rehearsal>')+line('G4 A4 B4 G4'),
        note('A4',96,'<articulations><tenuto/></articulations>')+note('G4',96)]), 0
    yield 'bow', score('Violin', [
        attr()+note('F4',marks='<technical><up-bow/><fingering>1</fingering></technical>')+line('A4 C5 D5'),
        note('E5',marks='<technical><down-bow/></technical>')+line('C5 A4 G4'),
        direction('<words>pizz.</words>')+line('A4 F4 B4 G4'),
        direction('<words>arco</words>')+note('G4',96,'<technical><harmonic><natural/></harmonic></technical>')+line('G4 D5'),
        note('D5',96,more='<notehead>diamond</notehead>')+line('E5 D5'),
        note('F4',96,'<glissando type="start" number="1"/>')+note('B4',96,'<glissando type="stop" number="1"/>'),
        direction('<words>con sord.</words>')+line('D5 A4 B4 E4'),
        note('G4',96)+note('E4',96)]), 0
    yield 'meter', score('Clarinet in B-flat', [
        attr(extra='<transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose>')+line('G4 A4 F4 C5'),
        line('G4 D5 A4 B4'), attr(fifths=-1,beats=3)+note('B4',alt=-1)+line('C5 G4'),
        line('A4 D5 G4'), attr('F',beats=3)+line('A2 D3 E3'),
        line('G3 D3 B2'),attr('G')+line('F4 B4 C5 G4'),line('E4 D4 C4 E4')]), 0
    rewind = '<backup><duration>192</duration></backup>'
    yield 'keyboard', score('Piano',[
        (attr('<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef>'
              '<clef number="2"><sign>F</sign><line>4</line></clef>') if i==0 else '')+
        (direction('<pedal type="start" line="yes"/>') if i==1 else direction('<pedal type="stop" line="yes"/>') if i==2 else '')+
        note(p,96,staff=1)+note('E5',96,staff=1,chord=True)+note('B4',96,staff=1)+
        rewind+note('B2',96,staff=2,voice=5)+note('F3',96,staff=2,voice=5)
        for i,p in enumerate(['C5','G4','A4','B4','G4','A4'])]), 0
    yield 'special', score('Guitar', [
        attr()+line('G4 E4 G4 D5'),
        note('G4',96,more='<notehead>x</notehead>')+note('B4',96),
        note('A4',96,more='<accidental>quarter-sharp</accidental>',alt=0.5)+line('C5 D5'),
        note('C4',96,'<arpeggiate/>')+note('E4',96,'<arpeggiate/>',chord=True)+note('G4',96,'<arpeggiate/>',chord=True)+note('F4',96),
        note('A4',96,'<technical><hammer-on type="start">H</hammer-on></technical>')+
        note('B4',96,'<technical><hammer-on type="stop"/></technical>'),
        '<harmony><root><root-step>C</root-step></root><kind>major</kind></harmony>'+line('C5 G4 E4 F4'),
        note('A4',96).replace('</note>','<lyric><text>la</text></lyric></note>')+line('B4 C5'),
        '<figured-bass><figure><figure-number>6</figure-number></figure></figured-bass>'+line('C4 E4 F4 G4')]), 0

    def chord(root, bass, alter=0):
        sign = f'<bass-alter>{alter}</bass-alter>' if alter else ''
        return (f'<harmony><root><root-step>{root}</root-step></root><kind>major</kind>'
                f'<bass><bass-step>{bass}</bass-step>{sign}</bass></harmony>')
    def figures(prefix, number, suffix):
        first = f'<prefix>{prefix}</prefix>' if prefix else ''
        last = f'<suffix>{suffix}</suffix>' if suffix else ''
        return (f'<figured-bass><figure>{first}<figure-number>{number}</figure-number>'
                f'{last}</figure></figured-bass>')
    yield 'figures', score('Cello',[
        attr('F')+chord('C','E')+line('E3 G3 F3 E3'),
        chord('D','F',1)+note('F3',alt=1,more='<accidental>sharp</accidental>')+line('A3 F3 D3'),
        chord('G','B',-1)+note('B2',alt=-1,more='<accidental>flat</accidental>')+line('D3 G3 D3'),
        figures('sharp',6,'')+line('A2 D3 G3 D3'),
        figures('flat',3,'')+line('G2 A2 B2 C3'),
        figures('',6,'plus')+line('F3 G3 B3 A3'),
        figures('',4,'sharp')+line('A2 G2 B2 C3'),
        chord('F','A')+line('A2 F3 G3 F3')]), 0


WORKER = """
from test_jobs import adapters, run
from pathlib import Path
import json, sys, subprocess
import pypdfium2 as pdf
d = Path(sys.argv[1])
def convert(src,dst):
    subprocess.run([adapters.executable('musescore',{}),'-o',d/dst,d/src],cwd=d,check=True,timeout=60,
                    creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0),capture_output=True)
if sys.argv[2]=='round':
    convert('edition.musicxml','studio.mscz')
    convert('studio.mscz','studio.musicxml')
else:
    convert('truth.musicxml','print.mscz')
    convert('print.mscz','print.musicxml')
    convert('print.mscz','print.pdf')
    scale=float(sys.argv[2])
    with pdf.PdfDocument(d/'print.pdf') as original:
        assert len(original)==1
        if scale:
            with pdf.PdfDocument.new() as scan:
                page=original[0]
                w,h=page.get_size()
                bitmap=page.render(scale=scale)
                flat=scan.new_page(w,h)
                obj=pdf.PdfImage.new(scan)
                obj.set_bitmap(bitmap)
                obj.set_matrix(pdf.PdfMatrix().scale(w,h))
                flat.insert_obj(obj)
                flat.gen_content()
                scan.save(d/'scan.pdf')
    path=d/('scan.pdf' if scale else 'print.pdf')
    with pdf.PdfDocument(path) as check:
        if scale: assert check[0].get_textpage().count_chars()==0
    result=run(dict(spec=dict(op='transcribe',pages='1')),path.read_bytes())[-1]
    (d/'omr.json').write_text(json.dumps(result),encoding='utf8')
"""


def worker(python, d, op):
    env = dict(os.environ, PYTHONUTF8="1", TEMP=str(d), TMP=str(d))
    subprocess.run([python, "-c", WORKER, d, str(op)], cwd=ROOT/"tools", env=env,
                   timeout=360, capture_output=True, check=True, creationflags=FLAGS)


def collect(python, out):
    for case, truth, scale in fixtures():
        d = out / case
        d.mkdir()
        (d/'truth.musicxml').write_text(truth, encoding='utf8')
        start = time.monotonic()
        try:
            worker(python, d, scale)
            label = 'candidate' if 'result' in json.loads((d/'omr.json').read_bytes()) else 'failed'
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
            label = type(error).__name__
            (d/'failure.txt').write_text(label, encoding='utf8')
        print(case, label, round(time.monotonic()-start,2), 'sec', flush=True)


def leaf(node):
    return ' '.join((node.text or '').split())


def staff_id(raw):
    digits = raw.strip().removeprefix('+')
    if not digits.isascii() or not digits.isdecimal() or int(digits) < 1:
        raise ValueError('Invalid staff number')
    return str(int(digits))


def verify_pitch_rows(truth, rows, counts):
    if 'transposed' not in counts:
        raise ValueError('Old measurements did not evaluate transposed pitch')
    data = [row for row in rows if row[6]=='transposed-pitch']
    actual = Counter((*r[:7], r[7]) for r in data if r[7] is not None)
    expected = Counter((*key,value) for key,values in observations(truth,transposed=True).items()
                       for value in values.elements())
    if (actual != expected or summarize(data) != counts['transposed'] or any(
            r[-1] == 'correct' and (r[7] is None or r[7] != r[8]) for r in data)):
        raise ValueError('Transposed pitch details disagree with reference')


def observations(text, *, transposed=False):
    """Use independent MusicXML cursors, not app time or Yui's bar index."""
    entries = defaultdict(Counter)
    for part_no, part in enumerate(ET.fromstring(text).findall('part'), 1):
        divisions = None
        shifts = {}
        for bar_no, bar in enumerate(part.findall('measure'), 1):
            now = Fraction()
            end = Fraction()
            anchor = None
            changes, pitched = [], []
            for tag in bar:
                staff = staff_id(tag.findtext('staff', '1'))
                voice = tag.findtext('voice', '1')
                onset = now

                def emit(group, name, value, lane=None):
                    key = (part_no, bar_no, lane or staff, voice, str(onset), group, name)
                    entries[key][str(value)] += 1

                if tag.tag == 'attributes':
                    if tag.find('divisions') is not None:
                        divisions = Fraction(tag.findtext('divisions'))
                        assert divisions > 0
                    for clef in tag.findall('clef'):
                        emit('A06','clef',(clef.findtext('sign'),clef.findtext('line'),clef.findtext('clef-octave-change','0')),
                             clef.get('number','1'))
                    for time_tag in tag.findall('time'):
                        emit('A05','meter',(time_tag.findtext('beats'),time_tag.findtext('beat-type')),time_tag.get('number','1'))
                        if time_tag.get('symbol') in ('common','cut'):
                            emit('E05','time-symbol',time_tag.get('symbol'))
                    for key in tag.findall('key'):
                        emit('A05','key',key.findtext('fifths'),key.get('number','1'))
                    if transposed:
                        for item in tag.findall('transpose'):
                            if (item.find('double') is not None or len(item.findall('chromatic')) != 1
                                    or len(item.findall('octave-change')) > 1):
                                raise ValueError('Ambiguous sounding pitch')
                            shift = Fraction(item.findtext('chromatic')) + 12*int(item.findtext('octave-change','0'))
                            lane = staff_id(item.get('number')) if 'number' in item.attrib else None
                            if any(at==now and (other==lane or None in (other,lane)) for at,other,_ in changes):
                                raise ValueError('Conflicting simultaneous transposition')
                            changes.append((now, lane, shift))
                    if tag.find('transpose') is not None:
                        emit('I05','transpose',tag.findtext('transpose/chromatic'))
                    if tag.find('staves') is not None:
                        emit('X02','staves',tag.findtext('staves'))
                elif tag.tag == 'direction':
                    if tag.find('offset') is not None:
                        onset += Fraction(tag.findtext('offset'))/divisions
                    for token in tag.findall('direction-type/*'):
                        k, v = token.tag, leaf(token)
                        if k == 'words':
                            group = {'arco':'I01', 'pizz.':'I01', 'con sord.':'I02', 'senza sord.':'I02'}.get(v,'E05')
                            emit(group,k,v)
                        elif k == 'dynamics':
                            for mark in token:
                                emit('E02','dynamic',mark.tag)
                        elif k == 'metronome':
                            emit('E01',k,(token.findtext('beat-unit'),token.findtext('per-minute')))
                        elif k in ('wedge','pedal','octave-shift'):
                            emit({'wedge':'E02','pedal':'X02','octave-shift':'A06'}[k],k,token.get('type'))
                        elif k == 'rehearsal':
                            emit('E05',k,v)
                elif tag.tag in ('backup','forward'):
                    now += Fraction(tag.findtext('duration'))/divisions * (-1 if tag.tag=='backup' else 1)
                    assert now >= 0
                    end = max(end,now)
                    anchor = None
                elif tag.tag == 'harmony':
                    emit('X03','harmony',(tag.findtext('root/root-step'),tag.findtext('root/root-alter','0'),tag.findtext('kind')))
                    if tag.find('bass') is not None:
                        emit('X03','bass-step',tag.findtext('bass/bass-step'))
                        emit('X03','bass-alter',str(Fraction(tag.findtext('bass/bass-alter','0'))))
                elif tag.tag == 'figured-bass':
                    for j, figure in enumerate(tag.findall('figure')):
                        emit('X03','figure-number',(j,figure.findtext('figure-number')))
                        for side in ('prefix','suffix'):
                            if figure.find(side) is not None:
                                emit('X03','figure-'+side,(j,figure.findtext(side)))
                elif tag.tag == 'note':
                    grace = tag.find('grace') is not None
                    duration = Fraction() if grace else Fraction(tag.findtext('duration'))/divisions
                    assert grace or duration>0
                    if tag.find('chord') is not None:
                        assert anchor is not None
                        onset = anchor
                        emit('A04','chord-member',str(duration))
                    else:
                        anchor = onset
                        now += duration
                    end = max(end,onset+duration)
                    pitch = ('rest' if tag.find('rest') is not None else
                             (tag.findtext('pitch/step'),str(Fraction(tag.findtext('pitch/alter','0'))),
                              tag.findtext('pitch/octave')))
                    emit('A01','event',(pitch,str(duration),grace))
                    if tag.find('cue') is not None:
                        emit('I05','cue',(pitch,str(duration)))
                    elif transposed and tag.find('pitch') is not None:
                        step, alter, octave = pitch
                        number = 12*(int(octave)+1) + (0,2,4,5,7,9,11)['CDEFGAB'.index(step)] + Fraction(alter)
                        pitched.append((onset, staff, voice, number, duration, grace))
                    if grace:
                        emit('E04','grace',(pitch,tag.findtext('type'),tag.find('grace').get('slash','no')))
                    if tag.findall('dot'):
                        emit('A01','dots',len(tag.findall('dot')))
                    if tag.find('accidental') is not None:
                        sign=tag.findtext('accidental')
                        emit('X01' if 'quarter' in sign else 'A01','accidental',sign)
                    if tag.find('time-modification') is not None:
                        emit('A02','ratio',(tag.findtext('time-modification/actual-notes'),tag.findtext('time-modification/normal-notes')))
                    for beam in tag.findall('beam'):
                        emit('A03','beam',(beam.get('number','1'),leaf(beam)))
                    for lyric in tag.findall('lyric/text'):
                        emit('X03','lyric',leaf(lyric))
                    for head in tag.findall('notehead'):
                        emit('I02' if leaf(head)=='diamond' else 'X01','head',leaf(head))
                    for tie in tag.findall('tie'):
                        emit('A04','tie',(pitch,tie.get('type')))
                    for mark in tag.findall('notations/*'):
                        k = mark.tag
                        if k in ('slur','glissando','tuplet','slide'):
                            group = {'slur':'A04','glissando':'I03','tuplet':'A02','slide':'I04'}[k]
                            emit(group,k,(pitch,mark.get('type')))
                        elif k == 'arpeggiate':
                            emit('X01',k,pitch)
                        elif k == 'fermata':
                            emit('E03',k,leaf(mark) or 'normal')
                        elif k in ('articulations','ornaments','technical'):
                            for item in mark:
                                group = ('E03' if k=='articulations' else
                                         ('A03' if item.tag=='tremolo' else 'E04') if k=='ornaments' else
                                         'I02' if item.tag=='harmonic' else
                                         'I04' if item.tag in ['hammer-on','pull-off','fret','string'] else 'I01')
                                emit(group,item.tag,(item.get('type'),leaf(item),tuple(x.tag for x in item)))
            if transposed:
                # The next voice can rewind across a transpose instruction.
                # Use score time, not the last instruction in document order.
                changes.sort(key=lambda x:x[0])
                cursor = 0
                for onset, staff, voice, number, duration, grace in sorted(pitched, key=lambda x:x[0]):
                    while cursor < len(changes) and changes[cursor][0] <= onset:
                        _, lane, shift = changes[cursor]
                        if lane is None:
                            shifts.clear()
                        shifts[lane] = shift
                        cursor += 1
                    note = number + shifts.get(staff, shifts.get(None, 0))
                    key = (part_no,bar_no,staff,voice,str(onset),'I05','transposed-pitch')
                    entries[key][str((str(note),str(duration),grace))] += 1
                for _, lane, shift in changes[cursor:]:
                    if lane is None:
                        shifts.clear()
                    shifts[lane] = shift
            entries[(part_no,bar_no,'*','*','0','A05','measure-duration')][str(end)] += 1
    assert entries
    if transposed:
        return {k:v for k,v in entries.items() if k[6]=='transposed-pitch'}
    return entries


def compare(reference, observed, status=None):
    """At equal position, pair exact multisets first. A displaced item
    counts as a missing reference plus an extra at its new position.
    Never align across missing measures, octaves, voices or staves.
    """
    rows = []
    for key in sorted(reference.keys() | observed.keys()):
        wanted, got = reference.get(key,Counter()), observed.get(key,Counter())
        common = wanted & got
        missing = sorted((wanted-common).elements())
        extra = sorted((got-common).elements())
        for value in common.elements():
            rows.append([*key,value,value,'correct'])
        for j in range(max(len(missing),len(extra))):
            expected = missing[j] if j < len(missing) else None
            actual = extra[j] if j < len(extra) else None
            rows.append([*key,expected,actual,status or (
                'extra' if expected is None else 'missing' if actual is None else 'wrong')])
    assert sum(r[-1]!='extra' for r in rows)==sum(x.total() for x in reference.values())
    return rows


def summarize(rows):
    counts = Counter(row[-1] for row in rows)
    total = len(rows)-counts['extra']
    return {'expected':total, **{k:counts[k] for k in
            ('correct','wrong','missing','extra','uncomparable','unevaluated')}}


def unflagged(candidate, rows):
    if candidate.get('mode')!='edition' or candidate.get('global'):
        return []
    held = set(candidate['held'])
    return [r for r in rows if r[-1] in ('wrong','extra','missing') and r[1] not in held]


def confirmation(candidate, rows, n):
    """Classify every reference bar. Keep unflagged differences outside
    the source span too; an invented extra bar is still an error.
    """
    grouped = defaultdict(list)
    for row in rows:
        grouped[row[1]].append(row)
    buckets = {k: [] for k in ('rejected', 'preview', 'global_hold', 'local_hold',
                                'unavailable', 'matching', 'different')}
    for bar in range(1, n+1):
        items = grouped[bar]
        if candidate.get('mode') == 'ensemble-preview':
            status = 'preview'
        elif candidate.get('mode') != 'edition':
            status = 'rejected'
        elif candidate.get('global'):
            status = 'global_hold'
        elif bar in candidate['held']:
            status = 'local_hold'
        elif (not any(r[6] == 'measure-duration' and r[7] is not None for r in items) or
              any(r[-1] not in ('correct', 'wrong', 'missing', 'extra') for r in items)):
            status = 'unavailable'
        else:
            status = 'different' if any(r[-1] != 'correct' for r in items) else 'matching'
        buckets[status].append(bar)
    denominator = len(buckets['matching']) + len(buckets['different'])
    differences = unflagged(candidate, rows)
    return dict(reference=n, evaluated=denominator, bars=buckets,
                unflagged_rows=len(differences),
                unexpected_bars=sorted({r[1] for r in differences if not 1 <= r[1] <= n}))


def confirmation_report(cases):
    counts = Counter()
    for case in cases.values():
        counts.update({k: len(bars) for k, bars in case['bars'].items()})
    reference = sum(c['reference'] for c in cases.values())
    evaluated = sum(c['evaluated'] for c in cases.values())
    differences = sum(c['unflagged_rows'] for c in cases.values())
    assert counts.total() == reference and counts['matching']+counts['different'] == evaluated
    verdict = ('differences' if differences else 'unavailable' if counts['unavailable'] else
               'no-evaluable-bars' if not evaluated else 'compared')
    return dict(reference=reference, evaluated=evaluated, totals=counts,
                unflagged_rows=differences, verdict=verdict, cases=cases)


def archived_confirmation(directory):
    """Read saved measurements only. Never execute Yui or launch Studio."""
    summary = json.loads((directory/'summary.json').read_bytes())
    cases = {}
    for name, truth, _ in fixtures():
        item = summary[name]
        if (directory/name/'truth.musicxml').read_text(encoding='utf8') != truth:
            raise ValueError('Reference changed: '+name)
        detail = json.loads((directory/name/'details.json').read_bytes())
        rows = detail['rows']['kanade']
        for kind in ('events', 'marks'):
            if summarize([r for r in rows if r[6]!='transposed-pitch' and (r[6]=='event') == (kind=='events')]) != item['counts']['kanade'][kind]:
                raise ValueError('Summary and details disagree: '+name)
        verify_pitch_rows(truth, rows, item['counts']['kanade'])
        n = max(k[1] for k in observations(truth))
        if n != item['bars']:
            raise ValueError('Reference bar count changed: '+name)
        cases[name] = confirmation(item['stages'].get('kanade', {}), rows, n)
    return confirmation_report(cases)


def verify_confirmation(report):
    if report['verdict'] == 'differences':
        raise RuntimeError('Unexpected semantic difference without a pending review')
    if report['verdict'] != 'compared':
        raise RuntimeError('No complete comparison of unheld edition bars: '+report['verdict'])


def selfcheck():
    """Do not silently drop duplicates, rests, changed values or a missing staff."""
    a = observations(score('Study',[attr()+line('D4 G4 E4')+note('')]))
    b = observations(score('Study',[attr()+line('D4 C4')+note('E4')+
                                      note('E4',chord=True)]))
    rows = compare(a,b)
    events = [r for r in rows if r[6]=='event']
    assert summarize(events)==dict(expected=4,correct=2,wrong=1,missing=1,extra=1,
                                   uncomparable=0,unevaluated=0)
    back = '<backup><duration>192</duration></backup>'
    # A trailing backup resets the voice cursor, not the bar's actual length.
    assert a==observations(score('Study',[attr()+line('D4 G4 E4')+note('')+back]))
    for state in ('uncomparable','unevaluated'):
        result = summarize(compare(a,{},state))
        assert result[state]==result['expected']>4 and result['correct']==0
    sample = next(raw for name,raw,_ in fixtures() if name=='figures')
    modified = sample.replace('<bass-step>E','<bass-step>D').replace('<bass-alter>1','<bass-alter>-1')
    modified = modified.replace('<prefix>sharp','<prefix>natural').replace('<suffix>plus','<suffix>sharp')
    changed = compare(observations(sample),observations(modified))
    assert Counter(r[6] for r in changed if r[-1]=='wrong')==Counter(
        ['bass-step','bass-alter','figure-prefix','figure-suffix'])
    review = dict(mode='edition', pending=True, held=[1,2])
    assert [r[1] for r in unflagged(review,changed)]==[4,6]
    assert not unflagged({**review,'global':True},changed)


def audit_bars(data, n):
    audit = data.get('assessment',{})
    states = {}
    for i, (start,count,state) in enumerate(audit.get('intervals',[])):
        uncertain = audit.get('uncertainFrom')
        for pos in range(start,start+count):
            states[pos] = ('uncomparable' if state=='failed' or not audit.get('mapped') or
                           uncertain is not None and i>=uncertain else
                           'unevaluated' if state=='pending' else 'checked')
    global_hold = any(idx is None for idx,_ in audit.get('findings',[]))
    return {i+1:{'comparison':states.get(i,'unevaluated'),
                 'held':global_hold or i in data.get('holds',[]),
                 'box':str(i) in data.get('boxes',{})} for i in range(n)}


CHECK = """async payload=>{
 const {createScore,digest,uid,readRecord,record}=await import('/document.mjs');
 const {parse,xml,study}=await import('/score.mjs');
 const {prepareReview,recordReview,reviewAudit}=await import('/rehearsal.mjs');
 const {jobBase,resultData}=await import('/jobs.mjs');
 const {recognitionCoverage,reviewRows}=await import('/result-review.mjs');
 const {withoutReceipt}=await import('/partial-review.mjs');
 const {studioCopy}=await import('/studio-copy.mjs');
 const {nestedXML}=await import('/tuplet-studio.mjs');
 const {ensemble,ensembleXML}=await import('/ensemble.mjs');
 const {ensembleGraphic}=await import('/ensemble-view.mjs');
 const {ensemblePlan}=await import('/ensemble-play.mjs');
 const {itinerary}=await import('/route.mjs');
 const {system,layout}=await import('/system.mjs');
 const data=payload.data?resultData(payload.data):null;
 const raw=data?.xml??payload.returned;
 const info={};
 let music;
 try{music=parse(raw)}
 catch(e){
   // Validate every staff before reporting a preserved copy. Do not
   // replace an unreadable measure with a made-up rest for scoring.
   const group=ensemble(raw);
   const plan=ensemblePlan(group,0,group.sizes.length-1);
   if(plan.more)throw Error('probe too long');
   for(let i=0;i<group.sizes.length;i++){
     if(/NaN|undefined/.test(ensembleGraphic(group,i)))throw Error('invalid layout');
   }
   info.mode='ensemble-preview';info.pending=true;
   info.route=plan.order.map(v=>v.index+1);info.xml=ensembleXML(group);
 }
 if(music){
   info.mode='edition';
   const opts={title:'T14',concert:'test',genre:'test',part:'test',bass:false};
   let score;
   if(data){
     const c=createScore({...opts,bars:study(false,true)});
     c.sourceId=uid('s');c.sourceHash=payload.hash;c.file={name:'synthetic.pdf',size:payload.size};
     const spec={version:c.sourceId,hash:c.sourceHash,revision:uid('e'),id:uid('job'),song:c.id,
       targets:[],base:await jobBase(c),op:'transcribe'};
     const next=await prepareReview(c,{spec,state:'done'},music,data);
     const rows=reviewRows(data.xml);
     if(rows.length!==next.measures.length)throw Error('recognition projection size');
     const coverage=recognitionCoverage(data,rows);
     const hash=await digest(new Blob([data.xml])),resultHash=await digest(new Blob([JSON.stringify(data)]));
     const receipt={id:spec.id,attempt:1,remote:false,hash,resultHash,editionHash:await withoutReceipt(next)};
     info.held=[...coverage.local.keys()].map(i=>i+1);
     info.global=!!coverage.global.length;
     info.pending=info.global||!!info.held.length;
     if(info.pending){
       let blocked=false;
       try{recordReview(structuredClone(next),spec,receipt,coverage,false)}catch{blocked=true}
       if(!blocked)throw Error('unverified without consent');
     }
     recordReview(next,spec,receipt,coverage,true);
     score=readRecord(structuredClone(record(next)));
     if(!!reviewAudit(score).unverified!==info.pending)throw Error('review status changed');
    }else{
   // Studio may omit movement-title. Match the importer's metadata
   // fallback while comparing every event exactly as exported.
   const title=music.title||'studio.musicxml',part=music.part||opts.part;
   score=readRecord(record(createScore({...opts,...music,title,part})));
 }
   for(let i=0;i<score.bars.length;i++){
     const svg=system(score,layout(score,[i],1,{prefix:true}),-1,-1,true);
     if(/NaN|undefined/.test(svg))throw Error('invalid layout');
   }
   info.route=itinerary(score.measures).map(v=>v.index+1);
   info.xml=xml(score);
 }
 const prepared=studioCopy(info.xml);
 if(prepared.unknown)info.withheld='unknown notation';
 else if(nestedXML(info.xml)||nestedXML(prepared.text))info.withheld='nested tuplet';
 else info.studio=prepared.text;
 return info;
}"""


def checked(page, data, raw):
    return page.evaluate(CHECK, {"data":data, "hash":hashlib.sha256(raw).hexdigest(), "size":len(raw)})


def review_controls(page):
    """Synthetic test doubles for the review boundary, NOT recognition.
    Exercise the real receipt, comparison, save and restore in the DOM.
    """
    bars = [attr()+line('C4 D4 E4 F4'), line('G4 F4 D4 C4'), line('B4 A4 G4 D4')]
    truth = observations(score('Control', bars))
    controls = {}
    for name, changed, held in [('normal', (), []), ('local-hold', (1,), [1]),
                                ('unflagged-error', (1, 2), [1])]:
        values = bars.copy()
        for i in changed:
            values[i] = values[i].replace('<octave>4', '<octave>5', 1)
        packet = dict(xml=score('Control', values), holds=held,
                      boxes={str(i): dict(page=1, x=.1+i*.25, y=.1, w=.24, h=.1) for i in range(3)},
                      assessment=dict(version=2, revision='control', mapped=True, uncertainFrom=None,
                                      intervals=[[i, 1, 'checked'] for i in range(3)],
                                      reasons=['control'] if held else [], findings=[[i, 0] for i in held]))
        candidate = checked(page, packet, b'synthetic-control')
        rows = compare(truth, observations(candidate['xml']))
        result = confirmation(candidate, rows, 3)
        assert result['evaluated'] == 3-len(held)
        assert result['bars']['local_hold'] == [i+1 for i in held]
        assert [r[1] for r in rows if r[-1]!='correct'] == [i+1 for i in changed]
        assert result['bars']['different'] == ([3] if name == 'unflagged-error' else [])
        assert [r[1] for r in unflagged(candidate, rows)] == result['bars']['different']
        controls[name] = result
        if name == 'normal':
            # The worker checked all bars. The UI still protects lyrics
            # which may not survive projection into the editable score.
            raw = packet['xml'].replace('</note>', '<lyric><text>la</text></lyric></note>', 1)
            protected = checked(page, dict(packet, xml=raw), b'synthetic-lyric')
            kept = confirmation(protected, compare(truth, observations(protected['xml'])), 3)
            assert kept['evaluated'] == 2 and kept['bars']['local_hold'] == [1]
            controls['ui-hold'] = kept
    return controls


def analyze(page, python, directory, truth, scale):
    truth_items = observations(truth)
    pitch_truth = observations(truth, transposed=True)
    stages, meta, errors = {}, {}, {}
    result_file = directory/'omr.json'
    packet = json.loads(result_file.read_bytes()) if result_file.is_file() else {}
    data = packet.get('result')
    printed = directory/'print.musicxml'
    if printed.is_file():
        stages['printed'] = printed.read_bytes()
    if data:
        stages['omr'] = data['xml']
        step = 'kanade'
        try:
            raw = (directory/('scan.pdf' if scale else 'print.pdf')).read_bytes()
            answer = checked(page, data, raw)
            stages['kanade'] = answer.pop('xml')
            prepared = answer.pop('studio',None)
            meta['kanade'] = answer
            step = 'studio'
            if not prepared:
                raise ValueError(answer.get('withheld','unverified notation'))
            (directory/'edition.musicxml').write_text(prepared, encoding='utf8')
            worker(python,directory,'round')
            stages['studio'] = (directory/'studio.musicxml').read_text(encoding='utf8')
            step = 'returned'
            restored = page.evaluate(CHECK, {'returned':stages['studio']})
            stages['returned'] = restored.pop('xml')
            restored.pop('studio',None)
            meta['returned'] = restored
        except Exception as error:
            errors[step] = type(error).__name__
            if step == 'studio' and answer.get('withheld'):
                errors[step] = answer['withheld']
            elif step in ('kanade','returned') and str(error):
                errors[step] = str(error).splitlines()[0][:180]
            print(directory.name, step, errors[step], flush=True)
    else:
        errors['omr'] = packet.get('error','no recognition result')
    n = max(key[1] for key in truth_items)
    audit = audit_bars(data or {}, n)
    counts, details = {}, {}
    for label in ('printed','omr','kanade','studio','returned'):
        if label not in stages:
            status = 'uncomparable' if label in errors else 'unevaluated'
            rows = compare(truth_items, {}, status)
        else:
            try:
                rows = compare(truth_items, observations(stages[label]))
            except (ArithmeticError, ValueError, AssertionError, ET.ParseError, TypeError) as error:
                errors[label] = type(error).__name__
                rows = compare(truth_items, {}, 'uncomparable')
        if label not in stages or label in errors:
            sounds = compare(pitch_truth, {}, 'uncomparable' if label in errors else 'unevaluated')
        else:
            try:
                sounds = compare(pitch_truth, observations(stages[label], transposed=True))
            except (ArithmeticError, ValueError, AssertionError, ET.ParseError, TypeError) as error:
                errors[label+'-transposed'] = type(error).__name__
                sounds = compare(pitch_truth, {}, 'uncomparable')
        details[label] = rows + sounds
        marks = [r for r in rows if r[6]!='event']
        counts[label] = {
            'events':summarize([r for r in rows if r[6]=='event']),
            'marks':summarize(marks),
            'transposed':summarize(sounds),
            'by_kind':{k:summarize([r for r in marks if r[5]+'/'+r[6]==k])
                       for k in sorted({r[5]+'/'+r[6] for r in marks})}}
    by_kind = defaultdict(Counter)
    for row in details['omr']:
        key = row[5]+'/'+row[6]
        source = audit.get(row[1],{})
        by_kind[key][source.get('comparison','uncomparable')] += 1
        if source.get('held'):
            by_kind[key]['held'] += 1
    # Retain incorrect items even in a bar that Yui checked or held.
    candidate = meta.get('kanade',{})
    unexpected = unflagged(candidate, details['kanade'])
    report = dict(scale=scale, bars=n, source=audit, stages=meta, counts=counts,
                  confirmation=confirmation(candidate, details['kanade'], n),
                  source_by_kind=by_kind, errors=errors, unflagged_differences=unexpected)
    (directory/'details.json').write_text(json.dumps(dict(
        fields=['part','bar','staff','voice','onset','group','kind','truth','observed','status'],
        rows=details,source=audit),ensure_ascii=False,indent=1), encoding='utf8')
    return report


class Static(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextmanager
def review_page():
    from playwright.sync_api import sync_playwright
    serve = functools.partial(Static,directory=str(ROOT/'app'))
    with http.server.ThreadingHTTPServer(('127.0.0.1',0),serve) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as tools:
                browser = tools.chromium.launch(channel='msedge',headless=True)
                page = browser.new_page(service_workers='block')
                origin = f'http://127.0.0.1:{server.server_port}'
                page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
                page.goto(origin+'/score.mjs')
                try:
                    yield page
                finally:
                    browser.close()
        finally:
            server.shutdown()


def evaluate(python, out):
    selfcheck()
    summary = {}
    with review_page() as page:
        controls = review_controls(page)
        (out/'review-controls.json').write_text(json.dumps(controls, indent=1), encoding='utf8')
        for case,truth,scale in fixtures():
            d = out/case
            assert (d/'truth.musicxml').read_text(encoding='utf8') == truth
            summary[case] = result = analyze(page,python,d,truth,scale)
            (out/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=1),encoding='utf8')
            print(case,result['counts']['omr']['events'],result['counts']['omr']['marks'],
                  'unheld bars compared', result['confirmation']['evaluated'], '/', result['bars'],
                  result['errors'],flush=True)
    print('T14 local results',out)
    report = confirmation_report({name: item['confirmation'] for name, item in summary.items()})
    (out/'confirmation.json').write_text(json.dumps(report, indent=1), encoding='utf8')
    print('Unheld edition bars compared',report['evaluated'],'/',report['reference'],
          dict(report['totals']),report['verdict'],flush=True)
    verify_confirmation(report)
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('python',type=Path)
    parser.add_argument('scratch',type=Path)
    args = parser.parse_args()
    if not __debug__:
        parser.error('Verification requires Python assertions')
    scratch = args.scratch.resolve(strict=True)
    python = args.python.resolve(strict=True)
    if any((parent/'.git').exists() for parent in [scratch,*scratch.parents]):
        parser.error('Choose a local path outside Git')
    out = Path(tempfile.mkdtemp(dir=scratch,prefix='n08-matrix-'))
    print('Local synthetic data',out,flush=True)
    collect(python,out)
    evaluate(python,out)


if __name__=='__main__':
    main()
