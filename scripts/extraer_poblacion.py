"""Extrae la tabla 3.3 de las proyecciones cantonales del INEC (revisión 2024)."""
import hashlib
import json
import sys
from pathlib import Path

import openpyxl

DATA = Path(__file__).resolve().parents[1] / "data"
SOURCE = "https://www.ecuadorencifras.gob.ec/documentos/web-inec/Poblacion_y_Demografia/Proyecciones_Poblacionales/censo_2022/revision_2024_areas/Tabulados_Estimacion_Proyeccion_v2.xlsx"


def extract(path):
    book = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        rows = list(book["3.3"].values)
    finally:
        book.close()
    years = [int(year) for year in rows[13][6::3]]
    if years != list(range(2010, 2036)) or any(v != "Total" for v in rows[14][8::3]):
        raise ValueError("Cambió la estructura de la tabla 3.3")
    population = {}
    for row in rows:
        if row[5] != "Total":
            continue
        code = int(row[3])
        values = row[8::3]
        if code in population or not all(isinstance(v, int) and v > 0 for v in values):
            raise ValueError(f"Revisar población del cantón {code}")
        population[code] = values
    shapes = json.loads((DATA / "cantones.geojson").read_text(encoding="utf-8"))
    if set(population) != {f["properties"]["code"] for f in shapes["features"]}:
        raise ValueError("Los códigos del INEC y de la cartografía difieren")
    national = next(row[8::3] for row in rows if row[1] == "Total Nacional")
    if tuple(map(sum, zip(*population.values()))) != national:
        raise ValueError("Los totales cantonales no coinciden con el total nacional")
    return dict(source=SOURCE, sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
                firstYear=years[0], population=population)


if __name__ == "__main__":
    result = extract(Path(sys.argv[1]))
    (DATA / "poblacion_cantonal.json").write_text(json.dumps(result) + "\n", encoding="utf-8")
