"""Shop Bot AI worker scaffold.

Only /health exists today. Transcription (faster-whisper) and photo
embedding endpoints are not implemented yet; business decisions stay in
the API/domain layer.
"""

from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="Shop Bot AI Worker", version="0.1.0")


class HealthResponse(BaseModel):
    status: str


@app.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    return HealthResponse(status="ok")
