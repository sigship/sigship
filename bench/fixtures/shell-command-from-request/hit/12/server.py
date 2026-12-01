import subprocess
from flask import Flask, request
app = Flask(__name__)

@app.get('/dns')
def dns():
    host = request.args.get('host', '')
    return subprocess.check_output('nslookup %s' % host, shell=True)
