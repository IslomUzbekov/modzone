import os
import socket
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BIN = Path(r'C:\Program Files\PostgreSQL\17\bin')
cluster = Path(tempfile.mkdtemp(prefix='shoestore-recovery-test-'))
with socket.socket() as sock:
    sock.bind(('127.0.0.1', 0))
    port = sock.getsockname()[1]
env = {key: value for key, value in os.environ.items()
       if not key.startswith('PG') and key not in (
           'SECRET_KEY', 'DB_NAME', 'DB_USER', 'DB_PASSWORD', 'DB_HOST', 'DB_PORT',
           'SHOESTORE_LOAD_DOTENV')}
env.update(SHOESTORE_TEST_PORT=str(port), DJANGO_SETTINGS_MODULE='config.settings.test',
           PYTHONIOENCODING='utf-8', PYTHONDONTWRITEBYTECODE='1')


def run(args):
    return subprocess.run([str(arg) for arg in args], cwd=ROOT, env=env, check=False).returncode


if run([BIN / 'initdb.exe', '-D', cluster / 'data', '-U', 'shoestore_recovery_test',
        '--auth=trust', '--encoding=UTF8', '--locale=C']):
    raise SystemExit('initdb failed')
started = False
try:
    if run([BIN / 'pg_ctl.exe', '-D', cluster / 'data', '-l', cluster / 'postgres.log',
            '-o', f'-h 127.0.0.1 -p {port}', '-w', 'start']):
        raise SystemExit('pg_ctl start failed')
    started = True
    print(f'Disposable test cluster: {cluster}; port={port}', flush=True)
    python = ROOT / 'venv/Scripts/python.exe'
    commands = [['check', '--database', 'default'],
                ['test', 'store.tests', '--noinput', '--verbosity', '2']]
    commands.append(['makemigrations', '--check', '--dry-run'])
    codes = [run([python, '-B', 'manage.py', *command, '--settings=config.settings.test'])
             for command in commands]
    print(f'CHECK_EXIT_CODES={codes}', flush=True)
finally:
    if started:
        stopped = run([BIN / 'pg_ctl.exe', '-D', cluster / 'data', '-m', 'fast', '-w', 'stop'])
        if stopped:
            raise SystemExit('Test cluster did not stop; inspect pg_ctl status')
raise SystemExit(max(codes))
