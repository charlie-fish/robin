"""Package the editor with a verified Windows x64 Node.js distribution."""
from hashlib import file_digest
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile
import argparse

ROOT = Path(__file__).resolve().parents[1]
NODE = 'node-v24.24.0-win-x64'
# https://nodejs.org/dist/v24.24.0/SHASUMS256.txt
SHA256 = '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'

GUIDE = """SuperPanel for Windows 10 and 11 (x64)

1. Use Extract All to unpack the whole ZIP into a folder.
2. Double-click Start SuperPanel.cmd in that folder.
3. Your browser will open the editor. Leave the command window open while editing.
   If the browser stays closed, open http://127.0.0.1:3000 yourself.
4. When you see Saved locally or Saved to account, press Ctrl+C in the command
   window to shut down. The next time, start from the same folder.

You can use the editor without an internet connection. Node.js is included.
The app runs only on your computer. Local accounts use a SQLite database in
%LOCALAPPDATA%\\Robin SuperPanel\\robin.sqlite. Guest edits stay in this browser
profile. Accounts and layouts on the shared test website are separate.

To transfer your work, choose Save file in the original editor, then Open file
here. Keep regular backups in a safe location, especially before clearing
browser data. Keep any file password you choose.

The editor does not communicate with SuperPanel hardware.
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('runtime', type=Path, help=f'https://nodejs.org/dist/v24.24.0/{NODE}.zip')
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    with args.runtime.open('rb') as source:
        if file_digest(source, 'sha256').hexdigest() != SHA256:
            parser.error('Node.js archive does not match the published SHA-256 digest.')
    with ZipFile(args.runtime) as runtime, ZipFile(args.output, 'w', ZIP_DEFLATED) as archive:
        def put(name, contents):
            archive.writestr('SuperPanel/' + name, contents)
        put('Read me.txt', GUIDE.replace('\n', '\r\n'))
        put('Start SuperPanel.cmd', (ROOT / 'Start SuperPanel.cmd').read_text().replace('\n', '\r\n'))
        put('package.json', (ROOT / 'package.json').read_bytes())
        for directory in ['public', 'server', 'standalone', 'licenses']:
            for path in sorted((ROOT / directory).iterdir()):
                if path.is_file() and not path.name.startswith('.'):
                    put(path.relative_to(ROOT).as_posix(), path.read_bytes())
        put('runtime/node.exe', runtime.read(NODE + '/node.exe'))
        put('runtime/LICENSE.txt', runtime.read(NODE + '/LICENSE'))
    print(args.output, args.output.stat().st_size, 'bytes')


if __name__ == '__main__':
    main()
