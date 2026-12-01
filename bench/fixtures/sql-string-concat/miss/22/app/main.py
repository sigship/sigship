from sqlalchemy import text
def search(db, q: str):
    return db.execute(text("SELECT id FROM products WHERE name ILIKE :q"), {"q": f"%{q}%"}).fetchall()
