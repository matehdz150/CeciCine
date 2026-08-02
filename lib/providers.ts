import {
  DeleteCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { docClient, TABLE } from "@/lib/dynamo";

/**
 * Catalogo de proveedores de stream, en la misma tabla bajo scope="providers".
 * La sort key `mediaId` guarda el nombre del proveedor.
 *
 * El orden en que se prueban NO es fijo: se calcula con lo aprendido de los
 * intentos reales, asi que los que fallan se hunden solos y los rapidos suben.
 */
const SCOPE = "providers";

/** Tras esto, el proveedor se salta un rato en vez de gastar el presupuesto. */
const COOLDOWN_FAILS = 3;
const COOLDOWN_MS = 1000 * 60 * 30;

export type Provider = {
  name: string;
  base: string;
  /** Plantillas con {base}, {id}, {season}, {episode}. */
  movieTemplate: string;
  tvTemplate: string;
  enabled: boolean;
  source: string;

  okCount: number;
  failCount: number;
  consecutiveFails: number;
  /** Suma de latencias exitosas; el promedio se deriva al leer. */
  totalMs?: number;
  avgMs?: number;
  lastCdn?: string;
  isMaster?: boolean;
  lastOkAt?: number;
  lastFailAt?: number;
  lastCheckedAt?: number;
};

/** Los que llevan {imdb} necesitan el id de IMDB, no el de TMDB. */
export function needsImdb(provider: Provider, kind: "movie" | "tv") {
  const template = kind === "tv" ? provider.tvTemplate : provider.movieTemplate;
  return Boolean(template?.includes("{imdb}"));
}

export function buildUrl(
  provider: Provider,
  kind: "movie" | "tv",
  tmdbId: string,
  season?: number,
  episode?: number,
  imdbId?: string | null,
) {
  const template = kind === "tv" ? provider.tvTemplate : provider.movieTemplate;

  if (!template || !provider.base) return "";

  return template
    .replaceAll("{base}", provider.base)
    .replaceAll("{imdb}", imdbId || "")
    .replaceAll("{id}", tmdbId)
    .replaceAll("{season}", String(season ?? 1))
    .replaceAll("{episode}", String(episode ?? 1));
}

/**
 * Puntaje mas alto = se prueba antes. Combina que funcione con que sea rapido,
 * porque un proveedor confiable pero de 20s arruina la experiencia igual.
 */
export function score(p: Provider, now = Date.now()) {
  if (!p.enabled) return -Infinity;

  // En enfriamiento: al final de la fila, pero no descartado — si todos los
  // demas fallan, sigue siendo mejor intentar que no devolver nada.
  const inCooldown =
    p.consecutiveFails >= COOLDOWN_FAILS &&
    now - (p.lastFailAt ?? 0) < COOLDOWN_MS;

  if (inCooldown) return -1000;

  const attempts = p.okCount + p.failCount;

  // Sin datos todavia: prioridad media, para que tenga oportunidad de probarse.
  if (attempts === 0) return 50;

  const successRate = p.okCount / attempts;
  const latencyPenalty = p.avgMs ? Math.min(p.avgMs / 1000, 30) : 15;

  return successRate * 100 - latencyPenalty;
}

export async function listProviders(): Promise<Provider[]> {
  const result = await docClient.send(
    new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: "#s = :s",
      ExpressionAttributeNames: { "#s": "scope" },
      ExpressionAttributeValues: { ":s": SCOPE },
    }),
  );

  return ((result.Items || []) as (Provider & { mediaId: string })[]).map(
    ({ mediaId, ...rest }) => ({
      ...rest,
      name: rest.name || mediaId,
      avgMs:
        rest.okCount > 0 && rest.totalMs
          ? Math.round(rest.totalMs / rest.okCount)
          : undefined,
    }),
  );
}

/** Los que hay que intentar, en el orden en que conviene intentarlos. */
export async function rankedProviders(): Promise<Provider[]> {
  const all = await listProviders();
  const now = Date.now();

  return all
    // Un registro sin plantilla o sin base no se puede consultar: se ignora
    // en vez de romper la reproduccion.
    .filter((p) => p.enabled && p.base && p.movieTemplate)
    .sort((a, b) => score(b, now) - score(a, now));
}

/**
 * Alta desde descubrimiento: NO pisa las estadisticas ni el `enabled` de uno
 * que ya existe. Solo refresca la plantilla por si cambio de formato.
 */
export async function upsertDiscovered(input: {
  name: string;
  base: string;
  movieTemplate: string;
  tvTemplate: string;
  source: string;
}) {
  await docClient.send(
    new UpdateCommand({
      TableName: TABLE,
      Key: { scope: SCOPE, mediaId: input.name },
      UpdateExpression:
        "SET #n = :n, #b = :b, movieTemplate = :m, tvTemplate = :t, #src = :src, " +
        "okCount = if_not_exists(okCount, :z), failCount = if_not_exists(failCount, :z), " +
        "consecutiveFails = if_not_exists(consecutiveFails, :z), " +
        "enabled = if_not_exists(enabled, :yes)",
      ExpressionAttributeNames: { "#n": "name", "#b": "base", "#src": "source" },
      ExpressionAttributeValues: {
        ":n": input.name,
        ":b": input.base,
        ":m": input.movieTemplate,
        ":t": input.tvTemplate,
        ":src": input.source,
        ":z": 0,
        ":yes": true,
      },
    }),
  );
}

/** Resultado de un intento real o de una verificacion programada. */
export async function recordAttempt(
  name: string,
  result: { ok: boolean; ms?: number; cdn?: string; isMaster?: boolean },
) {
  const now = Date.now();

  try {
    if (!result.ok) {
      await docClient.send(
        new UpdateCommand({
          TableName: TABLE,
          Key: { scope: SCOPE, mediaId: name },
          UpdateExpression:
            "SET failCount = if_not_exists(failCount, :z) + :one, " +
            "consecutiveFails = if_not_exists(consecutiveFails, :z) + :one, " +
            "lastFailAt = :now, lastCheckedAt = :now",
          ExpressionAttributeValues: { ":z": 0, ":one": 1, ":now": now },
        }),
      );
      return;
    }

    // Acumulamos el total y derivamos el promedio al leer: UpdateExpression
    // solo admite + y -, asi que una media movil con multiplicaciones no se
    // puede expresar aqui. De paso el promedio sale exacto y sin leer antes.
    const sets = [
      "okCount = if_not_exists(okCount, :z) + :one",
      "totalMs = if_not_exists(totalMs, :z) + :ms",
      "consecutiveFails = :z",
      "lastOkAt = :now",
      "lastCheckedAt = :now",
    ];
    const values: Record<string, unknown> = {
      ":z": 0,
      ":one": 1,
      ":now": now,
      ":ms": result.ms ?? 0,
    };

    if (result.cdn) {
      sets.push("lastCdn = :cdn");
      values[":cdn"] = result.cdn;
    }
    if (result.isMaster !== undefined) {
      sets.push("isMaster = :master");
      values[":master"] = result.isMaster;
    }

    await docClient.send(
      new UpdateCommand({
        TableName: TABLE,
        Key: { scope: SCOPE, mediaId: name },
        UpdateExpression: "SET " + sets.join(", "),
        ExpressionAttributeValues: values,
      }),
    );
  } catch (e) {
    // Registrar salud nunca debe tumbar una reproduccion.
    console.error("recordAttempt error", name, e);
  }
}

export async function setEnabled(name: string, enabled: boolean) {
  await docClient.send(
    new UpdateCommand({
      TableName: TABLE,
      Key: { scope: SCOPE, mediaId: name },
      UpdateExpression: "SET enabled = :e",
      // UpdateItem CREA el registro si no existe: sin esta condicion, activar
      // un proveedor borrado dejaba una fila fantasma sin plantillas que
      // reventaba /api/play al intentar leerlas.
      ConditionExpression: "attribute_exists(mediaId)",
      ExpressionAttributeValues: { ":e": enabled },
    }),
  );
}

export async function removeProvider(name: string) {
  await docClient.send(
    new DeleteCommand({ TableName: TABLE, Key: { scope: SCOPE, mediaId: name } }),
  );
}

export async function seedProviders(
  list: Array<{
    name: string;
    base: string;
    movieTemplate: string;
    tvTemplate: string;
    source: string;
  }>,
) {
  for (const p of list) {
    await upsertDiscovered(p);
  }

  return list.length;
}

/** Solo por si hace falta reemplazar uno a mano desde la configuracion. */
export async function putProvider(provider: Provider) {
  await docClient.send(
    new PutCommand({
      TableName: TABLE,
      Item: { scope: SCOPE, mediaId: provider.name, ...provider },
    }),
  );
}
