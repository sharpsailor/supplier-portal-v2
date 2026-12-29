"""Runs work on an untrusted file in its own process, which is killed if it takes too long or too much memory."""
import multiprocessing
import resource
import threading

SECONDS = 30  # below the 60 the API waits
MEMORY = 400 * 1024 * 1024  # below the container's 512 MB

# one file at a time, so the limits add up to what the container has
_one_at_a_time = threading.Lock()


def _child(send, memory, work, args):
    resource.setrlimit(resource.RLIMIT_AS, (memory, memory))
    try:
        send.send(("ok", work(*args)))
    except ValueError as error:
        send.send(("refused", str(error)))
    except MemoryError:
        send.send(("refused", "The workbook needs too much memory to read"))


def limited(work, args, seconds=SECONDS, memory=MEMORY):
    with _one_at_a_time:
        context = multiprocessing.get_context("spawn")
        receive, send = context.Pipe(duplex=False)
        child = context.Process(target=_child, args=(send, memory, work, args), daemon=True)
        child.start()
        send.close()
        try:
            if not receive.poll(seconds):
                raise ValueError("The workbook takes too long to read")
            outcome, value = receive.recv()
        except EOFError:
            raise ValueError("The workbook could not be read")
        finally:
            child.kill()
            child.join()
    if outcome != "ok":
        raise ValueError(value)
    return value
