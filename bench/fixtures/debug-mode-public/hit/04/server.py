from flask import Flask
from flask_socketio import SocketIO
app = Flask(__name__)
socketio = SocketIO(app)
socketio.run(app, host='0.0.0.0', port=5000, debug=True)
