// Drives an installed Chrome through its debugging port, so the check needs no package.
import { spawn } from "node:child_process"
import { existsSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"

function findChrome() {
  const names = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]
  const candidates = [
    process.env.CHROME_PATH,
    ...(process.env.PATH ?? "").split(delimiter).flatMap((dir) => names.map((n) => join(dir, n))),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  ]
  const found = candidates.find((path) => path && existsSync(path))
  if (!found)
    throw new Error("No Chrome found. Install it, or set CHROME_PATH to a Chromium browser.")
  return found
}

export async function launchBrowser() {
  const path = findChrome()
  const profile = mkdtempSync(join(tmpdir(), "design-check-"))
  const chrome = spawn(
    path,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--hide-scrollbars",
      // A headless browser has no mouse; the admin's 40px controls are for one (DESIGN.md).
      "--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2",
      // CI machines don't allow Chrome's sandbox; only our own pages are opened.
      ...(process.env.CI ? ["--no-sandbox"] : []),
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  )
  const exited = new Promise((resolve) => chrome.once("exit", resolve))
  // Stopped early (Ctrl+C, a timeout), the check still closes the browser and deletes its profile.
  // All in one go: Chrome is already shutting down after a Ctrl+C and ignores a polite signal,
  // and `node --test` kills its test files soon after passing the signal on.
  const cleanUp = () => {
    chrome.kill("SIGKILL")
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
  }
  const stop = () => process.exit(1)
  process.once("exit", cleanUp).once("SIGINT", stop).once("SIGTERM", stop)
  const url = await new Promise((resolve, reject) => {
    let output = ""
    chrome.stderr.on("data", (data) => {
      output += data
      const match = /DevTools listening on (ws:\S+)/.exec(output)
      if (match) resolve(match[1])
    })
    chrome.once("error", reject)
    exited.then(() => reject(new Error(`Chrome didn't start:\n${output}`)))
  })

  const socket = new WebSocket(url)
  await new Promise((resolve, reject) => {
    socket.onopen = resolve
    socket.onerror = reject
  })
  let lastId = 0
  const waiting = new Map()
  const listeners = new Map()
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    if (message.id === undefined) {
      listeners.get(message.sessionId)?.(message)
      return
    }
    const { resolve, reject } = waiting.get(message.id)
    waiting.delete(message.id)
    if (message.error) reject(new Error(message.error.message))
    else resolve(message.result)
  }
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      waiting.set(++lastId, { resolve, reject })
      socket.send(JSON.stringify({ id: lastId, method, params, sessionId }))
    })

  return {
    /** A tab with its own cookies, `width` pixels wide. */
    async newPage(width) {
      const { browserContextId } = await send("Target.createBrowserContext")
      const { targetId } = await send("Target.createTarget", {
        url: "about:blank",
        browserContextId,
      })
      const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true })
      const command = (method, params) => send(method, params, sessionId)
      const requests = new Set()
      let quietSince = Date.now()
      listeners.set(sessionId, ({ method, params }) => {
        if (method === "Network.requestWillBeSent") requests.add(params.requestId)
        else if (method === "Network.loadingFinished" || method === "Network.loadingFailed")
          requests.delete(params.requestId)
        else return
        quietSince = Date.now()
      })
      await command("Page.enable")
      await command("Network.enable")
      await command("Emulation.setDeviceMetricsOverride", {
        width,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
      })

      const evaluate = async (expression) => {
        const { result, exceptionDetails } = await command("Runtime.evaluate", {
          expression,
          awaitPromise: true,
          returnByValue: true,
        })
        if (exceptionDetails)
          throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
        return result.value
      }

      return {
        evaluate,
        setHeaders: (headers) => command("Network.setExtraHTTPHeaders", { headers }),
        /** Opens `address` and waits for its title, its fonts and 200ms without requests. */
        async open(address) {
          quietSince = Date.now()
          await command("Page.navigate", { url: address })
          const deadline = Date.now() + 15_000
          for (;;) {
            const isQuiet = requests.size === 0 && Date.now() - quietSince > 200
            const isReady =
              isQuiet &&
              (await evaluate(
                `location.href !== "about:blank" && document.readyState === "complete" && document.fonts.status === "loaded" && !!document.querySelector("h1, table")`,
              ).catch(() => false))
            if (isReady) return
            if (Date.now() > deadline) throw new Error(`${address} didn't finish loading`)
            await new Promise((resolve) => setTimeout(resolve, 25))
          }
        },
      }
    },
    async close() {
      process.off("exit", cleanUp).off("SIGINT", stop).off("SIGTERM", stop)
      socket.close()
      chrome.kill()
      await exited
      rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
    },
  }
}
