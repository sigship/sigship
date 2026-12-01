import subprocess
from fastapi import FastAPI
app = FastAPI()

@app.post('/download')
def download(url: str):
    subprocess.run(f"yt-dlp -o media/%(id)s.%(ext)s {url}", shell=True)
    return {'ok': True}
