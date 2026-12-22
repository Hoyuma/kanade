"""T14 comparison boundary only. No Studio, Audiveris or model execution."""
import unittest

import verify_notation_matrix as matrix


class MatrixTests(unittest.TestCase):
    def test_same_input_and_both_workers_must_succeed(self):
        import tempfile
        from pathlib import Path
        from verify_notation_vision import verify_pair
        with tempfile.TemporaryDirectory() as tmp:
            arms = [Path(tmp)/s for s in ('offline', 'live')]
            for root in arms:
                d = root/'scan'
                d.mkdir(parents=True)
                (d/'scan.pdf').write_bytes(b'synthetic')
                (d/'omr.json').write_text('{"result":{"xml":"test"}}')
            check = lambda: verify_pair(*arms, 'scan', 2)
            self.assertFalse(check())
            (arms[0]/'scan'/'omr.json').write_text('{"error":"unavailable"}')
            (arms[1]/'scan'/'failure.txt').write_text('failed')
            (arms[1]/'scan'/'scan.pdf').write_bytes(b'changed')
            self.assertEqual(len(check()), 3)

    def test_transposition_across_bars_and_other_voices(self):
        def pitches(bars):
            return matrix.observations(matrix.score('Control', bars), transposed=True)
        change = '<transpose><chromatic>-2.0</chromatic><octave-change>-1</octave-change></transpose>'
        one = matrix.note('C4')
        two = matrix.note('C4', voice=2)
        rewind = '<backup><duration>96</duration></backup>'
        bar = matrix.attr()+one+'<attributes>'+change+'</attributes>'+one+rewind+two+two
        rows = pitches([bar, one])
        self.assertEqual([next(iter(v)) for v in rows.values()],
                         [str((str(k),'1',False)) for k in [60,60,46,46,46]])
        other = pitches([bar.replace('<transpose>', '<transpose number="2">'), one])
        self.assertEqual(matrix.summarize(matrix.compare(rows,other))['wrong'], 3)
        self.assertEqual(matrix.summarize(matrix.compare(rows,{},'unevaluated'))['unevaluated'], 5)

    def test_cues_ambiguous_shifts_and_archives(self):
        def fixture(attrs, note=matrix.note('C4')):
            return matrix.score('Control', [matrix.attr(extra=attrs)+note])
        def observe(score):
            return matrix.observations(score,transposed=True)
        shift = '<transpose number=" +01 "><chromatic>-2</chromatic></transpose>'
        text = fixture(shift)
        self.assertEqual(observe(text), observe(fixture(shift.replace(' +01 ','1'))))
        self.assertNotEqual(observe(text), observe(fixture(shift.replace(' +01 ','2'))))
        cue = fixture(shift, matrix.note('C4').replace('<note>', '<note><cue/>'))
        self.assertFalse(observe(cue))
        self.assertTrue(any(k[6]=='cue' for k in matrix.observations(cue)))
        for attrs in (shift+shift,shift.replace('</transpose>','<chromatic>0</chromatic></transpose>')):
            with self.assertRaises(ValueError):
                observe(fixture(attrs))
        for counts in ({}, {'transposed':matrix.summarize([])}):
            with self.assertRaises(ValueError):
                matrix.verify_pitch_rows(text, [], counts)
        rows = matrix.compare(observe(text),observe(text))
        matrix.verify_pitch_rows(text, rows, {'transposed':matrix.summarize(rows)})
        rows[0][8]='bad'
        with self.assertRaises(ValueError):
            matrix.verify_pitch_rows(text, rows, {'transposed':matrix.summarize(rows)})

    def test_transposition_loss_is_not_a_written_pitch_error(self):
        _, text, _ = next(f for f in matrix.fixtures() if f[0]=='meter')
        lost = text.replace('<chromatic>-2</chromatic>', '<chromatic>0</chromatic>')
        original, changed = [matrix.observations(s,transposed=True) for s in (text,lost)]
        rows = matrix.compare(original,changed)
        self.assertEqual(matrix.summarize(rows)['wrong'], 28)
        events = matrix.compare(matrix.observations(text), matrix.observations(lost))
        self.assertEqual(sum(r[6]=='event' and r[-1]=='correct' for r in events), 28)
        candidate = dict(mode='edition',held=[1], **{'global':False})
        self.assertFalse(matrix.unflagged(candidate, events))
        self.assertEqual(len(matrix.unflagged(candidate, rows)), 24)

    @staticmethod
    def cases():
        bars = [matrix.attr()+matrix.line('G4 A4 F4 D4'), matrix.line('D4 B4 D4 G4')]
        return bars, matrix.observations(matrix.score('Control', bars))

    def test_all_held_or_unreadable_never_pass(self):
        _, truth = self.cases()
        rows = matrix.compare(truth, truth)
        reviews = [{}, {'mode':'ensemble-preview'}, {'mode':'edition','held':[1, 2], 'global':False},
                   {'mode':'edition','held':[], 'global':True}]
        result = matrix.confirmation_report({str(i):matrix.confirmation(data, rows, 2)
                                             for i, data in enumerate(reviews)})
        self.assertEqual((result['evaluated'], result['reference']), (0, 8))
        self.assertEqual(result['verdict'], 'no-evaluable-bars')
        self.assertEqual([result['totals'][name] for name in ('rejected','preview','local_hold','global_hold')],
                         [2, 2, 2, 2])
        with self.assertRaises(RuntimeError):
            matrix.verify_confirmation(result)

    def test_missing_extra_and_incomparable(self):
        bars, truth = self.cases()
        edition = {'mode':'edition','held':[], 'global':False}
        for changed, key, value in ((bars[:1], 'different', [2]), (bars+[bars[-1]], 'matching', [1, 2])):
            actual = matrix.observations(matrix.score('Control', changed))
            report = matrix.confirmation(edition, matrix.compare(truth, actual), 2)
            self.assertEqual(report['bars'][key], value)
            self.assertEqual(report['unexpected_bars'], [3] if len(changed)==3 else [])
            self.assertEqual(report['evaluated'], 2)
            with self.assertRaises(RuntimeError):
                matrix.verify_confirmation(matrix.confirmation_report({'fixture':report}))
        for issue in ('uncomparable', 'unevaluated'):
            report = matrix.confirmation(edition, matrix.compare(truth, {}, issue), 2)
            self.assertEqual(report['bars']['unavailable'], [1, 2])
            self.assertEqual(report['evaluated'], 0)
            self.assertEqual(matrix.confirmation_report({'case': report})['verdict'], 'unavailable')
            with self.assertRaises(RuntimeError):
                matrix.verify_confirmation(matrix.confirmation_report({'fixture':report}))

    def test_real_review_controls_and_nested_conversion_guard(self):
        matrix.selfcheck()
        with matrix.review_page() as page:
            controls = matrix.review_controls(page)
            for key in ('normal', 'local-hold'):
                matrix.verify_confirmation(matrix.confirmation_report({key:controls[key]}))
            negative = controls['unflagged-error']
            self.assertEqual(negative['bars']['different'], [3])
            self.assertEqual(negative['bars']['local_hold'], [2])
            with self.assertRaises(RuntimeError):
                matrix.verify_confirmation(matrix.confirmation_report({'negative':negative}))
            written = page.evaluate("""async ()=>{
              const {splitGroup}=await import('/rhythm.mjs');
              const {createScore}=await import('/document.mjs');
              const {tone,xml}=await import('/score.mjs');
              const bar=[tone(28,8)];
              splitGroup(bar,0,5,4);
              const score=()=>xml(createScore({bars:[bar],title:'T14',part:'Piano',genre:'',concert:'',bass:false}));
              const plain=score();
              splitGroup(bar,1,3,2);
              return [plain,score()];
            }""")
            allowed, refused = [page.evaluate(matrix.CHECK, {'returned':raw}) for raw in written]
            self.assertIn('studio', allowed)
            self.assertNotIn('studio', refused)
            self.assertEqual(refused['withheld'], 'nested tuplet')
            self.assertIn('<tuplet ', refused['xml'])


if __name__ == '__main__':
    unittest.main()
