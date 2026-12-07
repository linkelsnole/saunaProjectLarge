"""Read-only DataServer trend probe. Run next to the gateway with SESSION_TOKEN set."""
import argparse
import json
import os
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def registers(node):
    yield from node.get('jsonData', [])
    for child in node.get('childs', []):
        yield from registers(child)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('base_url', help='DataServer base URL, e.g. http://127.0.0.1:4567')
    parser.add_argument('--mode', type=int)
    parser.add_argument('--log-num', type=int)
    args = parser.parse_args()
    if (args.mode is None) != (args.log_num is None):
        parser.error('pass --mode and --log-num together')
    token = os.environ.get('SESSION_TOKEN')
    if not token:
        parser.error('SESSION_TOKEN must be set')
    opener = build_opener(NoRedirect())

    def read(path, query=None):
        url = args.base_url.rstrip('/') + '/api/ess2/' + path
        if query:
            url += '?' + urlencode(query)
        start = time.monotonic()
        req = Request(url, headers={'SessionToken': token, 'Accept': 'application/json'})
        with opener.open(req, timeout=15) as response:
            data = json.load(response)
        return data, round((time.monotonic() - start) * 1000)

    tree, ms = read('streamdata2/tree')
    if not isinstance(tree, dict) or not ('jsonData' in tree or 'childs' in tree):
        raise ValueError('Unexpected tree response')
    rows = list(registers(tree))
    print(f'Tree: {len(rows)} registers, {ms} ms')
    mode, idx = args.mode, args.log_num
    if mode is None:
        for row in rows:
            mode = row.get('streamMode')
            idx = row.get('logNum', row.get('idx'))
            if isinstance(mode, int) and isinstance(idx, int):
                print(f'Register: {row.get("regName")}, mode={mode}, logNum={idx}')
                break
        else:
            fields = sorted(rows[0]) if rows else []
            raise ValueError(f'No explicit logNum/idx in tree. Fields: {fields}. Supply verified --mode and --log-num.')
    end = int(time.time() * 1000)
    for minutes in (15, 60):
        query = dict(mode=mode, logNum=idx, timeInMS1=end-minutes*60_000, timeInMS2=end)
        try:
            result, ms = read('streamdata2/get', query)
        except HTTPError as exc:
            if exc.code not in (404, 405):
                raise
            points, ms = read('streamdata/get', query)
        else:
            report = result['o1']
            if report['errors']:
                raise ValueError('DataServer reported errors: ' + str(report['errors']))
            points = result['o2']
        if not isinstance(points, list) or any(not isinstance(p, dict) or
                not isinstance(p.get('timeStamp'), (int, float)) or
                not isinstance(p.get('value'), (int, float)) for p in points):
            raise ValueError('Unexpected trend points')
        print(f'{minutes} minutes: {len(points)} points, {ms} ms')


if __name__ == '__main__':
    try:
        main()
    except (HTTPError, URLError, OSError, ValueError, KeyError) as error:
        raise SystemExit(str(error))
