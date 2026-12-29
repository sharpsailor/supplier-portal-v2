from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool

from .extract import extract
from .sandbox import limited

MAX_BYTES = 30 * 1024 * 1024
app = FastAPI(title="Document service")


@app.get("/health")
def health():
    return {"ok": True}


# the body is the workbook itself; this service keeps nothing and has no database
@app.post("/extract")
async def read_workbook(request: Request, currency: str, part_number: str | None = None):
    content = await request.body()
    if len(content) > MAX_BYTES:
        raise HTTPException(413, "The file is over 30 MB")
    try:
        return await run_in_threadpool(limited, extract, (content, currency, part_number))
    except ValueError as error:
        raise HTTPException(422, str(error))
