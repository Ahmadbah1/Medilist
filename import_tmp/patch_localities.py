#!/usr/bin/env python3
"""Ajoute les 14 localités réelles manquantes (pharmacies Ubipharm) à server/localities.js.
Insertion après une ancre unique (dernière entrée de chaque région concernée)."""
from pathlib import Path

p = Path('server/localities.js')
src = p.read_text(encoding='utf-8')

INSERTIONS = [
    ("'Nkolafamba'", ", 'Boumnyebel', 'Ebebda', 'Éséka', 'Ngoumou', 'Nkoteng', 'Soa'"),
    ("'Baleng'", ", 'Babadjou', 'Bamendjou', 'Koutaba', 'Malentouen', 'Santchou'"),
    ("'Somadép'", ", 'Pouma'"),
    ("'Ngoulemakong'", ", 'Kyossi'"),
    ("'Bakassi'", ", 'Mutengene'"),
]

for anchor, addition in INSERTIONS:
    n = src.count(anchor)
    assert n == 1, f"ancre {anchor!r} trouvée {n} fois (attendu 1)"
    src = src.replace(anchor, anchor + addition)

p.write_text(src, encoding='utf-8')
print("localities.js mis à jour")
