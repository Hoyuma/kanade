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
