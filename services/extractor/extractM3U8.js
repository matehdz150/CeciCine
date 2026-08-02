import puppeteer from "puppeteer";

let browser = null;

async function getBrowser() {
  // Si Chromium murio o se quedo colgado, la instancia guardada sigue ahi pero
  // ya no sirve: todas las extracciones devolvian vacio hasta reiniciar el
  // contenedor a mano. Comprobarlo aqui hace que se recupere solo.
  if (browser && !browser.isConnected()) {
    console.log("♻️ navegador desconectado, recreando");
    try {
      await browser.close();
    } catch {}
    browser = null;
  }

  if (!browser) {
    browser = await puppeteer.launch({
      headless: "new",
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--no-zygote",
        "--single-process",
        "--disable-blink-features=AutomationControlled",
      ],
    });
  }
  return browser;
}

/**
 * Un master playlist lista variantes de calidad; uno de media lista segmentos.
 * Es la diferencia entre que el reproductor pueda adaptar la calidad o quede
 * clavado en la que el player incrustado haya elegido (normalmente 4K).
 */
function isMasterPlaylist(body) {
  return typeof body === "string" && body.includes("#EXT-X-STREAM-INF");
}

function looksLikePlaylist(url, contentType = "") {
  return (
    url.includes(".m3u8") ||
    url.includes("playlist") ||
    contentType.includes("mpegurl")
  );
}

/**
 * Si solo capturamos la variante, el master suele estar al lado con un nombre
 * convencional: .../index-s2160p-v1-a1.m3u8 -> .../index.m3u8
 */
async function findMasterNextTo(variantUrl, headers) {
  let base;

  try {
    base = new URL(variantUrl);
  } catch {
    return null;
  }

  const dir = base.href.slice(0, base.href.lastIndexOf("/") + 1);
  const candidates = ["index.m3u8", "master.m3u8", "playlist.m3u8"];

  for (const name of candidates) {
    const candidate = dir + name;

    // Si la variante ya se llama asi, no tiene caso volver a pedirla.
    if (candidate === variantUrl.split("?")[0]) continue;

    try {
      const res = await fetch(candidate, {
        headers,
        signal: AbortSignal.timeout(5000),
      });

      if (!res.ok) continue;

      const body = await res.text();

      if (isMasterPlaylist(body)) {
        console.log("🎯 master derivado:", candidate);
        return candidate;
      }
    } catch {
      // Candidato inexistente o lento: seguimos con el siguiente.
    }
  }

  return null;
}

export async function extractVideoData(pageUrl, signal, timeoutMs) {
  let page = null;

  try {
    const browser = await getBrowser();
    page = await browser.newPage();

    const result = {
      // Variante suelta: sirve, pero sin poder cambiar de calidad.
      variant: null,
      // Master: lo que de verdad queremos.
      master: null,
      subtitles: new Set(),
    };

    let resolveStream;
    const streamFound = new Promise((res) => (resolveStream = res));

    // 20s fijos dejaban fuera a proveedores pesados (mapple, primesrc): sus
    // paginas cargan anuncios e iframes anidados antes de soltar el m3u8, y
    // nos rendiamos justo antes. Ahora lo decide quien llama.
    const HARD_TIMEOUT = Math.min(Math.max(Number(timeoutMs) || 20000, 10000), 60000);
    const startTime = Date.now();

    // 🧠 stealth
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, "webdriver", {
        get: () => false,
      });
    });

    const userAgent =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";

    await page.setUserAgent(userAgent);

    // 🔥 interception más seguro
    await page.setRequestInterception(true);

    page.on("request", (req) => {
      const url = req.url();
      const type = req.resourceType();

      // ⚠️ SOLO bloquea imágenes
      if (type === "image") {
        return req.abort();
      }

      if (
        url.includes("doubleclick") ||
        url.includes("analytics") ||
        url.includes("ads")
      ) {
        return req.abort();
      }

      // 🎯 subs
      if (url.includes(".vtt") || url.includes(".srt")) {
        result.subtitles.add(url);
      }

      req.continue();
    });

    // 🎯 La decisión se toma leyendo el cuerpo, no adivinando por la URL:
    // el master y la variante se llaman casi igual.
    page.on("response", async (res) => {
      if (result.master) return;

      const url = res.url();
      const contentType = res.headers()["content-type"] || "";

      if (!looksLikePlaylist(url, contentType)) return;

      let body;
      try {
        body = await res.text();
      } catch {
        // Respuesta ya descartada por Chromium.
        return;
      }

      if (isMasterPlaylist(body)) {
        console.log("🏅 MASTER:", url);
        result.master = url;
        resolveStream();
        return;
      }

      if (!result.variant) {
        console.log("🔥 variante:", url);
        result.variant = url;
        // No resolvemos todavia: damos margen a que aparezca el master.
      }
    });

    signal?.addEventListener("abort", () => resolveStream());

    try {
      await page.goto(pageUrl, {
        waitUntil: "networkidle2",
        timeout: HARD_TIMEOUT,
      });

      // 🎬 interacción fuerte
      await page.evaluate(() => {
        const tryPlay = () => {
          const video = document.querySelector("video");
          if (video) {
            video.muted = true;
            video.play().catch(() => {});
          }

          document.querySelectorAll("button").forEach((btn) => {
            if ((btn.textContent || "").toLowerCase().includes("play")) {
              btn.click();
            }
          });
        };

        tryPlay();
        setTimeout(tryPlay, 1000);
        setTimeout(tryPlay, 2000);
      });

      // 🔥 evitar loops infinitos
      const explored = new Set();

      const exploreFrames = async () => {
        const frames = page.frames();

        for (const frame of frames) {
          try {
            const url = frame.url();

            if (!url || explored.has(url)) continue;
            explored.add(url);

            if (
              url.includes("embed") ||
              url.includes("player") ||
              url.includes("video")
            ) {
              console.log("🧠 iframe:", url);

              await frame.evaluate(() => {
                const video = document.querySelector("video");
                if (video) {
                  video.muted = true;
                  video.play().catch(() => {});
                }
                document.body.click();
              });
            }
          } catch {}
        }
      };

      // 🔁 loop controlado. Con la variante ya en mano seguimos un poco mas
      // por si el master aparece, pero sin agotar el timeout completo.
      let variantSeenAt = null;
      const GRACE_AFTER_VARIANT = 2500;

      while (!result.master && Date.now() - startTime < HARD_TIMEOUT) {
        if (result.variant) {
          if (variantSeenAt === null) variantSeenAt = Date.now();
          if (Date.now() - variantSeenAt > GRACE_AFTER_VARIANT) break;
        }

        await exploreFrames();
        await new Promise((r) => setTimeout(r, 700));
      }

      // 🔁 retry si no encontró nada
      if (!result.master && !result.variant) {
        console.log("🔁 retrying...");

        await page.reload({ waitUntil: "networkidle2" });

        await new Promise((r) => setTimeout(r, 3000));
      }

      if (!result.master) {
        await Promise.race([
          streamFound,
          new Promise((r) => setTimeout(r, 3000)),
        ]);
      }
    } catch {
      console.log("⚠️ navegación incompleta");
    }

    // Ultimo recurso: probar los nombres tipicos junto a la variante.
    if (!result.master && result.variant) {
      result.master = await findMasterNextTo(result.variant, {
        "User-Agent": userAgent,
        Referer: pageUrl,
      });
    }

    const stream = result.master || result.variant;

    console.log(
      result.master
        ? "✅ devolviendo master (calidad adaptativa)"
        : "⚠️ devolviendo variante (calidad fija)",
    );

    // El CDN de cada proveedor valida el Referer contra SU propio dominio.
    // Sin devolverlo, el proxy tendria que adivinar y acabaria mandando el de
    // otro, que es exactamente lo que nos daba 403 y 404 falsos.
    let referer = null;
    try {
      referer = new URL(pageUrl).origin + "/";
    } catch {}

    return {
      stream,
      referer,
      isMaster: Boolean(result.master),
      subtitles: [...result.subtitles],
    };
  } catch (e) {
    console.log("💀 error:", e.message);
    return { stream: null, referer: null, isMaster: false, subtitles: [] };
  } finally {
    if (page && !page.isClosed()) {
      try {
        await page.close();
      } catch {}
    }
  }
}
