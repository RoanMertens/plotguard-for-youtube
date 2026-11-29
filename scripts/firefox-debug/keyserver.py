import os, http.server

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(os.environ['K'].encode())
        self.server.done = True

    def log_message(self, *args):
        pass

server = http.server.HTTPServer(('127.0.0.1', 8799), Handler)
server.done = False
while not server.done:
    server.handle_request()
