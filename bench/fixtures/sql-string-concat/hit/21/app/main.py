from fastapi import FastAPI, Depends
from sqlalchemy import text
app = FastAPI()

@app.get('/api/products')
def search(q: str = '', db=Depends(get_db)):
    return db.execute(text(f"SELECT id, name FROM products WHERE name ILIKE '%{q}%'")).fetchall()
