"""Settings from environment variables. Importing this module loads backend/.env."""
import os

from dotenv import load_dotenv

load_dotenv()

DEV_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"]  # Vite dev server


def allowed_origins() -> list[str]:
    """Sites that may call the API: the dev server plus FRONTEND_ORIGINS (comma-separated)."""
    extra = [origin.strip().rstrip("/") for origin in os.getenv("FRONTEND_ORIGINS", "").split(",")]
    return DEV_ORIGINS + [origin for origin in extra if origin]
