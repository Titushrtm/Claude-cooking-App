#!/usr/bin/env python3
"""Schreibt js/images.js: welche Rezepte (img/r/<slug>.webp) eine Skizze haben.
Nach dem Hinzufügen neuer Bilder einmal ausführen: python3 tools/build-images.py"""
import os, json
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
names = sorted(f[:-5] for f in os.listdir(os.path.join(root, 'img/r')) if f.endswith('.webp'))
with open(os.path.join(root, 'js/images.js'), 'w') as f:
    f.write('// Automatisch erzeugt von tools/build-images.py – Rezepte mit Skizze\n')
    f.write('window.RECIPE_IMAGES = ' + json.dumps(names, ensure_ascii=False) + ';\n')
print(len(names), 'Bilder')
