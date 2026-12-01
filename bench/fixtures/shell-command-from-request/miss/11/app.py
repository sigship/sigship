import subprocess
from flask import Flask, request
app = Flask(__name__)

@app.get('/echo')
def echo():
    msg = request.args.get('msg')
    subprocess.run(f"echo {msg}", shell=False)
    return 'ok'
