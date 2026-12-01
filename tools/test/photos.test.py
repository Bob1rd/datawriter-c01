#!/usr/bin/env python3
"""Checks the name-matching rules of tools/build-photos.py against cases that went wrong once.
   python3 tools/test/photos.test.py"""
import importlib.util
import os
import sys

here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('build_photos', os.path.join(here, '..', 'build-photos.py'))
bp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bp)

fails = []


def check(what, got, want):
    if got != want:
        fails.append(f'{what}: got {got}, want {want}')


def last(label, name):
    k = bp.name_keys(name)
    return bp.only_last(bp.fold(label), k, set(bp.fold(name).split()))


def full(label, name):
    t = bp.fold(label)
    return bp.names_full(set(t.split()), t.replace(' ', ''), bp.name_keys(name))


# The last name alone, with nothing else that could be a name.
check('Smith.jpg', last('Smithson', 'Ann Smithson'), True)
check('title and last name', last('Mayor Castor headshot 2023 wide', 'Jane Castor'), True)
check('short form of the first name', last('Ken Bryan', 'Kenneth J. Bryan'), True)
check('suffix', last('Reives Sr', 'Robert T. Reives'), True)
# A last name that is someone else's first name: Gordon Finnegan is not Governor Mark Gordon.
check('last name used as a first name', last('Gordon Finnegan', 'Mark Gordon'), False)
# Another person with the same last name: Nona Johnson is not Fred Johnson.
check('another first name', last('Nona Johnson Commerce Headshot', 'Fred Johnson'), False)
check('a caption', last('Image of Lt. Governor Kounalakis signing bill', 'Eleni Kounalakis'), False)
# First and last name together.
check('alt text', full('Commissioner Iliana Holguin', 'Iliana Holguin'), True)
check('file name run together', full('johnsmithson', 'John Smithson'), True)
check('nickname', full('Bubba McDonald', 'Lauren "Bubba" McDonald'), True)
check('different first name', full('Nona Johnson', 'Fred Johnson'), False)
# Alt text that names a different person than the file name does.
check('alt names someone else', bp.names_someone_else(bp.fold('Commissioner Daugherty'), {'brad', 'davis'}), True)
check('alt names this person', bp.names_someone_else(bp.fold('District 4 - Councilmember Robinson'), {'derrick', 'robinson'}), False)
# An image filed as the lieutenant governor's.
check('LG file', bool(bp.LG_FILE.search(bp.fold('LG-Headshot-Circle'))), True)
check('not an LG file', bool(bp.LG_FILE.search(bp.fold('Elgin-Headshot'))), False)

if fails:
    print('\n'.join(fails))
    sys.exit(1)
print('ok: portrait matching rules')
