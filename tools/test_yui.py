"""Use synthetic data only. Run with python tools/test_yui.py."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from yui import HOST, allowed, regions, inspect_score, clean_recognition

class BoundaryTests(unittest.TestCase):
    def test_keep_layout_capabilities_without_user_metadata(self):
        value = clean_recognition("""<score-partwise><identification><encoding>
            <encoder>Synthetic</encoder>
            <supports element="print" attribute="new-system" type="yes" value="yes"/>
            <supports element="print" attribute="new-page" type="no" hidden="Synthetic">Synthetic</supports>
        </encoding></identification></score-partwise>""")
        self.assertNotIn("Synthetic", value)
        self.assertIn('attribute="new-system"', value)
        self.assertIn('attribute="new-page"', value)

    def test_remove_workstation_metadata(self):
        xml = r"""<score-partwise>
          <identification>
            <creator>Composer</creator>
            <source>C:\Users\Synthetic\Temp\book.png</source>
            <miscellaneous><miscellaneous-field>file:///tmp/score</miscellaneous-field></miscellaneous>
            <encoding><encoder>PC account</encoder></encoding>
          </identification>
          <part-list/>
        </score-partwise>"""
        clean = clean_recognition(xml)
        self.assertNotRegex(clean, "Synthetic|source|miscellaneous|encoding|PC account")
        self.assertIn("Composer", clean)

    def test_origin(self):
        headers={"Host":HOST,"Origin":"http://"+HOST,"X-Kanade":"1"}
        self.assertTrue(allowed(headers))
        for key in headers:
            self.assertFalse(allowed(dict(headers, **{key:'invalid'})))
        self.assertFalse(allowed({**headers,'Transfer-Encoding':'chunked'}))

    def test_original_page_numbers(self):
        with TemporaryDirectory() as temp:
            folder=Path(temp)
            (folder/'source').mkdir()
            (folder/'mapping.json').write_text(json.dumps([dict(page=4,pixels=[500,1000])]))
            (folder/'source/map.json').write_text(json.dumps([dict(page=1,box=[-10,300,250,1200])]))
            self.assertEqual(regions(folder),{'0':dict(page=4,x=0,y=.3,w=.5,h=.7)})

    def test_real_harness_when_available(self):
        try:
            from qwen_local_harness.scores import music
        except ImportError:
            self.skipTest("Yui is not installed")
        import subprocess
        root=Path(__file__).resolve().parents[1]
        code="import {study,xml} from './app/score.mjs';console.log(xml({bars:study(),part:'vn',title:'test'}))"
        xml=subprocess.check_output(['node','--input-type=module','-e',code],cwd=root).decode()
        data=dict(xml=xml,at=1,text='2小節目の1音目はファ♯')
        result=inspect_score(None,data,"correct")
        before=music.inspect(music.parse(xml.encode()))
        after=music.inspect(music.parse(result["xml"].encode()))
        self.assertEqual(after[1]["events"][0]["pitch"],"F#4")
        self.assertEqual(before[:1]+before[2:],after[:1]+after[2:])
        with self.assertRaises(music.Problem):
            inspect_score(None,dict(data,at=0),"correct")

if __name__=="__main__":
    unittest.main()
