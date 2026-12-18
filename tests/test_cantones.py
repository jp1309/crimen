import csv
import json
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


class CantonMapTests(unittest.TestCase):
    def test_each_csv_code_has_one_polygon_feature(self):
        shapes = json.loads((ROOT / "data/cantones.geojson").read_text(encoding="utf-8"))
        codes = set()
        for feature in shapes["features"]:
            code = feature["properties"]["code"]
            self.assertIsInstance(code, int)
            self.assertNotIn(code, codes)
            codes.add(code)
            self.assertIn(feature["geometry"]["type"], ("Polygon", "MultiPolygon"))
            self.assertTrue(feature["geometry"]["coordinates"])

        with (ROOT / "homicidios_clean.csv").open(encoding="utf-8-sig", newline="") as source:
            used = {int(row["codigo_canton"]) for row in csv.DictReader(source)}
        self.assertEqual(used - codes, set())
