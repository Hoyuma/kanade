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

    def test_recognition_does_not_overwrite_an_existing_original(self):
        try:
            import qwen_local_harness.scores
        except ImportError:
            self.skipTest("Yui is not installed")
        import yui
        with TemporaryDirectory() as tmp:
            original = Path(tmp)/"original"
            original.write_bytes(b"prior")
            with self.assertRaises(FileExistsError):
                yui.transcribe(None, Path(tmp), b"%PDF-test", "")
            self.assertEqual(original.read_bytes(), b"prior")

    def test_final_positions_and_all_reasons_survive_missing_geometry(self):
        from unittest.mock import patch
        import yui
        try:
            from qwen_local_harness.scores import alignment, layout, pipeline
        except ImportError:
            self.skipTest("Yui is not installed")
        from xml.etree import ElementTree as ET
        def prepare(p):
            original = p.folder.parent / "original"
            self.assertEqual(original.read_bytes(), b"%PDF-test")
            self.assertEqual((p.folder/"input").read_bytes(), original.read_bytes())
            self.assertFalse(original.samefile(p.folder/"input"))
            root=ET.fromstring("""<score-partwise><part id="P"><measure number="1">
              <attributes><measure-style><multiple-rest>2</multiple-rest></measure-style></attributes>
              <note><rest measure="yes"/><duration>4</duration></note></measure>
              <measure number="3"><note><rest/><duration>4</duration></note></measure>
              <measure number="4"><note><rest/><duration>4</duration></note></measure></part></score-partwise>""")
            d=p.folder/"r0"
            d.mkdir()
            plan=dict(rests={"0":2},rows=[3],total=4)
            (d/"score.musicxml").write_bytes(ET.tostring(layout.expand(root,plan["rests"])))
            (d/"intervals.musicxml").write_bytes(ET.tostring(root))
            pipeline.write_json(d/"layout.json",plan)
            holds=[dict(index=i%3,reason="理由"+str(i)) for i in range(42)]
            holds.append(dict(index=0,scope="score",reason="全体"))
            p.update(mapped=True,best="r0",measures=3,layout=plan,holds=holds,checked=[1],unchecked=2)
        with TemporaryDirectory() as tmp, patch.object(pipeline.Pipeline,"prepare",prepare), patch.object(alignment,"build",side_effect=ValueError):
            r=yui.transcribe(None,Path(tmp),b"%PDF-test","")
        self.assertEqual(r["boxes"],{})
        self.assertEqual(r["holds"],[0,1,2,3])
        if "assessment" in r:
            a=r["assessment"]
            self.assertEqual(a["intervals"],[[0,2,"checked"],[2,1,"pending"],[3,1,"pending"]])
            self.assertEqual(a["findings"][-2:],[[2,41],[None,42]])
            self.assertEqual(len(a["reasons"]),43)
        else:
            self.assertTrue(any("理由41" in t for t in r["report"]))

if __name__=="__main__":
    unittest.main()
