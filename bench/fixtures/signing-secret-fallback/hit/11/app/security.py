import os
from jose import jwt
SECRET_KEY = os.getenv("JWT_SECRET", "changeme-in-prod")
def issue(sub: str) -> str:
    return jwt.encode({"sub": sub}, SECRET_KEY, algorithm="HS256")
