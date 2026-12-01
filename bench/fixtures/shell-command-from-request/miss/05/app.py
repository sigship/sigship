import subprocess
from flask import Flask, request
app = Flask(__name__)

@app.get('/thumb')
def thumb():
    filename = request.args.get('file')
    subprocess.run(['convert', filename, 'out.png'], check=True)
    return 'ok'
