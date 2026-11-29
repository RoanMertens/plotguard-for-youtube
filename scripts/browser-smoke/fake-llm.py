import json, os, http.server
class H(http.server.BaseHTTPRequestHandler):
    def cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', 'authorization, content-type')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    def reply(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code); self.cors(); self.send_header('content-type', 'application/json'); self.end_headers(); self.wfile.write(data)
    def do_OPTIONS(self):
        self.send_response(204); self.cors(); self.end_headers()
    def authed(self):
        return self.headers.get('Authorization') == 'Bearer good'
    def do_GET(self):
        if not self.authed(): return self.reply(401, {'error': {'message': 'Incorrect API key provided'}})
        self.reply(200, {'data': [{'id': 'model-b'}, {'id': 'model-a'}]})
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['content-length'])))
        if not self.authed(): return self.reply(401, {'error': {'message': 'Incorrect API key provided'}})
        here = os.environ.get('FAKE_LLM_DIR', '.')
        json.dump(body, open(os.path.join(here, 'last_request.json'), 'w'), indent=1)
        count = os.path.join(here, 'request_count.txt')
        n = int(open(count).read()) + 1 if os.path.exists(count) else 1
        open(count, 'w').write(str(n))
        verdict = open(os.path.join(here, 'verdict.json')).read() if os.path.exists(os.path.join(here, 'verdict.json')) else 'OK'
        self.reply(200, {'choices': [{'message': {'content': 'Here you go: ' + verdict}}]})
http.server.HTTPServer(('127.0.0.1', 8766), H).serve_forever()
