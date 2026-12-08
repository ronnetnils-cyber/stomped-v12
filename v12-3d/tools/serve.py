"""Mini-serveur local de Stomped : écoute sur 127.0.0.1 par défaut,
ou sur l'interface privée WireGuard / LAN si --wg / --lan / IP est passé.
"""
import functools
import http.server
import os
import socket
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.mjs': 'text/javascript',
                      '.json': 'application/json', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream'}

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


def find_wg_ip():
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip.startswith('10.99.'):
                return ip
    except OSError:
        pass
    return '10.99.0.195'


if __name__ == '__main__':
    args = sys.argv[1:]
    port = int(args[0]) if args and args[0].isdigit() else 8774
    host = '127.0.0.1'
    if '--wg' in args:
        host = find_wg_ip()
    elif len(args) > 1 and not args[1].startswith('--'):
        host = args[1]
    handler = functools.partial(Handler, directory=ROOT)
    with http.server.ThreadingHTTPServer((host, port), handler) as srv:
        print('Stomped : http://%s:%d/v12-3d/' % (host, port), flush=True)
        srv.serve_forever()
