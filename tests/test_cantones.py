import csv
import json
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


class CantonMapTests(unittest.TestCase):
    def test_population_covers_every_canton_and_year(self):
        data = ROOT / "data"
        shapes = json.loads((data / "cantones.geojson").read_text(encoding="utf-8"))
        source = json.loads((data / "poblacion_cantonal.json").read_text(encoding="utf-8"))
        population = source["population"]
        self.assertEqual(set(population), {str(f["properties"]["code"]) for f in shapes["features"]})
        self.assertEqual(source["firstYear"], 2010)
        for values in population.values():
            self.assertEqual(len(values), 26)
            self.assertTrue(all(isinstance(n, int) and n > 0 for n in values))
        self.assertEqual(sum(values[16] for values in population.values()), 18243816)
        self.assertEqual(population["901"][16], 3007696)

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
