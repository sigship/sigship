import os
from flask import Flask, request
app = Flask(__name__)

@app.post('/whois')
def whois():
    domain = request.form['domain']
    return os.popen('whois ' + domain).read()
