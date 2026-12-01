import os
from flask import Flask, request
app = Flask(__name__)

@app.get('/thumb')
def thumb():
    filename = request.args.get('file')
    os.system(f"convert uploads/{filename} -resize 200x200 thumbs/{filename}")
    return 'ok'
