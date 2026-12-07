"""Mini-serveur local de Stomped : écoute uniquement sur ce PC (127.0.0.1).

Il force le bon type des fichiers .js (Windows peut les annoncer comme du texte,
et le navigateur refuse alors de charger les modules) et désactive le cache.
"""
import functools
import http.server
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.mjs': 'text/javascript',
                      '.json': 'application/json', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream'}

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8767
    handler = functools.partial(Handler, directory=ROOT)
    with http.server.ThreadingHTTPServer(('127.0.0.1', port), handler) as srv:
        print('Stomped : http://127.0.0.1:%d/v12-3d/' % port)
        srv.serve_forever()
