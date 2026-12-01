from app import app
def test_run():
    app.run(host='0.0.0.0', debug=True)
