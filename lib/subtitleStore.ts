import { gunzipSync, gzipSync } from "node:zlib";
import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { docClient, SCOPE_SUBTITLES, TABLE } from "@/lib/dynamo";

/**
 * Almacen permanente de subtitulos.
 *
 * OpenSubtitles solo permite ~200 descargas diarias por IP, y su pagina de
 * error avisa que insistir se paga con un bloqueo de firewall de 24 horas.
 * Wyzie no ayuda con eso: en el plan gratis su unico proveedor con resultados
 * es "charlie", que ES OpenSubtitles — las URLs apuntan a dl.opensubtitles.org.
 *
 * Asi que la unica salida real es no bajar dos veces el mismo archivo. Aqui se
 * guarda el VTT ya convertido, y a diferencia del cache en memoria, esto
 * sobrevive a los redeploys. Un titulo popular se descarga una vez en la vida.
 */

/**
 * Id del archivo en OpenSubtitles, sacado de la URL.
 *
 * La llave NO puede ser la URL completa: trae un token `vrf-XXXX` que puede
 * cambiar, y entonces el mismo archivo se veria como uno nuevo. El id final es
 * estable.
 */
export function subtitleFileId(url: string): string | null {
  const match = url.match(/\/file\/(\d+)/);
  return match ? match[1] : null;
}

export async function getStoredSubtitle(url: string): Promise<string | null> {
  const id = subtitleFileId(url);
  if (!id) return null;

  try {
    const result = await docClient.send(
      new GetCommand({
        TableName: TABLE,
        Key: { scope: SCOPE_SUBTITLES, mediaId: id },
      }),
    );

    const gz = result.Item?.vtt as Uint8Array | undefined;
    if (!gz) return null;

    return gunzipSync(Buffer.from(gz)).toString("utf-8");
  } catch (e) {
    // Un fallo aqui no debe impedir servir el subtitulo: se cae al upstream.
    console.error("subtitle store read failed", e);
    return null;
  }
}

export async function storeSubtitle(url: string, vtt: string): Promise<void> {
  const id = subtitleFileId(url);
  if (!id) return;

  try {
    const gz = gzipSync(Buffer.from(vtt, "utf-8"));

    // DynamoDB corta en 400 KB por item. Un VTT comprimido ronda los 30 KB,
    // pero mas vale no intentar guardar el que se salga de rango.
    if (gz.byteLength > 380_000) return;

    await docClient.send(
      new PutCommand({
        TableName: TABLE,
        Item: {
          scope: SCOPE_SUBTITLES,
          mediaId: id,
          vtt: gz,
          bytes: gz.byteLength,
          storedAt: Date.now(),
        },
      }),
    );
  } catch (e) {
    // Sin TTL a proposito: un subtitulo ya publicado nunca cambia.
    console.error("subtitle store write failed", e);
  }
}
