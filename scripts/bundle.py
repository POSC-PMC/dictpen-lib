"""Assemble a local SDK archive from the release directories. Never upload it."""
import argparse
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
FOLDERS = ('packages', 'native', 'prebuilds', 'templates', 'examples', 'spec',
           'profiles', 'docs', 'scripts', 'tests')
EXTENSIONS = {'.py', '.js', '.mjs', '.cjs', '.ts', '.c', '.h', '.json', '.md',
              '.txt', '.png', '.so', '.vue', '.amr'}


def files():
    selected = [ROOT / 'README.md', ROOT / 'package.json',
                ROOT / 'evidence/x7p/acceptance.md', ROOT / 'evidence/x7p/01-index.png']
    capture = ROOT / 'evidence/x7p/offline-1795924076'
    selected.extend(capture / name for name in
                    ('result.json', '01-index.png', '02-power.png', '03-perf.png', '04-commit.png'))
    for folder in FOLDERS:
        for path in (ROOT / folder).rglob('*'):
            if path.is_symlink():
                raise ValueError('Unexpected symlink: ' + str(path))
            if path.is_file() and not {'node_modules', '__pycache__', '.git'}.intersection(path.parts):
                if path.suffix not in EXTENSIONS:
                    raise ValueError('Unreviewed file type: ' + str(path))
                selected.append(path)
    return sorted(selected, key=lambda p: p.relative_to(ROOT).as_posix())


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('out', type=Path, help='a new .zip outside the release directories')
    out = parser.parse_args().out.resolve()
    if out.suffix != '.zip' or any(out.is_relative_to(ROOT / folder) for folder in FOLDERS):
        raise SystemExit('Choose a new .zip outside the release directories')
    selected = files()
    out.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(out, 'x') as archive:
        for p in selected:
            entry = ZipInfo('dictpen-sdk/' + p.relative_to(ROOT).as_posix())
            entry.compress_type = ZIP_DEFLATED
            archive.writestr(entry, p.read_bytes())
    with ZipFile(out) as archive:
        if archive.testzip() is not None or len(archive.infolist()) != len(selected):
            raise SystemExit('Archive verification failed')
        for p in selected:
            if archive.read('dictpen-sdk/' + p.relative_to(ROOT).as_posix()) != p.read_bytes():
                raise SystemExit('Project changed during packaging: ' + str(p))
    print(f'{out}: {len(selected)} files, {out.stat().st_size} bytes')
